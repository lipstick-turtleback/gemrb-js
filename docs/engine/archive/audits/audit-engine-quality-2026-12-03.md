# Engine quality / sanity / compatibility / truthfulness audit — 2026-12-03

> **Method.** Static, read-only line-by-line comparison of `packages/engine` (and the host
> seams) against the GemRB oracle `_blobs_/gemrb-master/gemrb/` and the Python
> `GUIScripts/`, run by 6 audit subagents over disjoint slices plus a parent cross-check.
> **No code was modified in this round.** The per-slice working notes (with full per-finding
> evidence, quoted JS + C++ and suggested directions) live in the git-ignored
> `grb-tmp/audit-2026-12-03/` (`core-scriptable.md`, `gui-core.md`, `plugins-importers.md`,
> `effects-combat.md`, `guiscripts-host.md`, `js-sanity.md`; 2 531 lines total). This file is
> the committed record (AGENTS.md rule 20); the open P0/P1 rows are also entered in
> [`found-issues.md`](../../found-issues.md) (rule 18).
>
> **Fix status (r1702).** Every P0/P1 row below is fixed except row 16 (mechanical stale-cite
> pass, bodies verified correct) and row 17 (a documented deviation, not a bug). Each fixed row
> carries its status and pinning test in
> [`found-issues-archive.md`](../../found-issues-archive.md#2026-12-03--full-engine-quality--sanity--compatibility-sweep-6-slices);
> the round's changes are logged in [`decisions.md`](../../decisions.md) under 2026-12-03 · r1702 and
> r1703. The P2 notes below are **not** all fixed, but every bug-shaped one is: r1702 landed the
> PST overlay colour refs, blended-BAM timing, IWD2-only `CENTER_PICTURES`, the store pane
> captions, the input-queue cap and the engine's host log global; r1703 landed the
> `bonusAgainstCreature` arm, the `Item.js` glow opcode, the per-area WED/TIS retention and the
> `PathFinder` bail-out (ported for shape — the hang it was filed as is **disproven**, see the
> archive row), and closed the stale-cite row with the `npm run check:cites` gate. The
> `MapControl` per-frame buffer is **disproven** as a divergence: upstream allocates its vector
> per call too. r1705 then drained the bounds/typing and wrong-branch groups (familiar and
> moncrate bounds, `Init`'s boolean contract, the cancelled-pointer click, the empty-list
> asserts, the KEY duplicate order, the double scrollview update, the mislabeled TIS) and
> settled the last two as documented deviations at the video/format seam (RGB colour keying,
> a corrupt TIS stride), and closed the audio chunk geometry (`WAVReader`'s 4096-byte split,
> row 36). The remaining notes there were re-checked and stand as written: `checkBored` and the
> cache-directory scan are **disproven** (upstream has neither guard nor an index that stays
> correct under eviction), while `TextContainer`'s post-exclusion row skip and the SAV
> compressed-image retention are **kept port additions**, each with its reason in the code and
> in archive rows 48–51. **No finding of this sweep is open.** The severity key still reads as
> written at audit time.

> **Severity key.** P0 = real behavioral divergence / live bug / upstream mechanism replaced by
> a host stand-in · P1 = minor divergence, missing upstream sub-branch or law, wrong/stale oracle
> cite, or a JS-only hazard (rule 12/21) · P2 = note, latent-only edge, hygiene, or question.
>
> **Scope actually read.** ~13 000 lines of JS read side-by-side with the oracle, plus
> mechanical diffs of whole registries (opcode names + flag sets, action/trigger name
> coverage, CHU record layouts, all importer headers). Not read (and therefore _not_ called
> clean): see [Coverage gaps](#coverage-gaps).

---

## Verdict at a glance

The port is **structurally honest and behaviorally faithful in the overwhelming majority of
the code**. Where whole tables could be machine-diffed, they match exactly:

| Mechanical check                                               | Result                                                                                                                     |
| -------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------- |
| FXOpcodes registration (names + flags)                         | **375 / 375 identical** (the one apparent gap, `Cure:ImprovedInvisible`, is commented out upstream at `FXOpcodes.cpp:496`) |
| IWDOpcodes registration                                        | **113 / 113 + flags**                                                                                                      |
| PSTOpcodes registration                                        | **25 / 25 + flags**                                                                                                        |
| C++ action names dispatchable from `GameScript/ActionLinks.js` | **624 / 624**                                                                                                              |
| C++ trigger names dispatchable (`GameScript/*TriggerLinks.js`) | **421 / 421**                                                                                                              |
| `EffectQueue` timing tables                                    | 4/4 element-for-element                                                                                                    |
| Effect-resistance / save / immunity chain order                | exact (`CheckResistances → CheckLevel → CheckOpcodeImmunity → CheckMagicResistance → CheckSaves`)                          |
| CHUImporter record layouts                                     | all 7 records cross-checked (IESDP + NearInfinity + oracle)                                                                |
| Vendored `src/data/**`                                         | byte-identical to the pinned checkout (previous sweep, unchanged)                                                          |
| `npm test` at audit time                                       | **5 745 passed / 0 failed / 212 skipped** (71 s; peak tree RSS 1.80 GiB of the 4 GiB ceiling)                              |
| `npm run check:purity`                                         | 0 errors / 0 warnings over 438 engine files — _but see J2, the gate itself has holes_                                      |

What this round found is a thin, shallow layer of defects on top of that: **2 P0, 26 unique P1,
46 P2**.

| Slice                                                                                                     | Files/LOC read                               | P0    | P1     | P2     |
| --------------------------------------------------------------------------------------------------------- | -------------------------------------------- | ----- | ------ | ------ |
| `core-scriptable` (Actor, Game, Core, SaveGame*, WorldMap, Calendar, Rest, DualClass, LevelUp, Inventory) | ~5 000 LOC + full reads of the small classes | 0     | 2      | 10     |
| `gui-core` (GUI/**, CHUImporter, FontManager, Interface*)                                                 | ~6 000 LOC, function-by-function             | 0     | 2      | 7      |
| `plugins-importers` (all importers/readers)                                                               | ~6 500 JS / ~2 300 oracle LOC                | 0     | 6      | 12     |
| `effects-combat` (Effect/EffectQueue/FXOpcodes*/Item/Spell/Projectile/PathFinder/GameScript)              | ~3 200 LOC + ~9 000 by table diff            | 1     | 4      | 5      |
| `guiscripts-host` (GUIScripts/**, apps/game, platform-*, sdl, SDLVideo/Audio)                             | ~5 500 LOC                                   | 1     | 8      | 7      |
| `js-sanity` (all 438 engine files + hosts, static scan)                                                   | 172 814 LOC scanned, ~4 700 read             | 0     | 5      | 5      |
| **Total**                                                                                                 |                                              | **2** | **26** | **46** |

**Character of the findings.** Nothing points at a wrong algorithm. The recurring shapes are
(a) a handful of **invented or inverted parameters** (PST colour refs, `fxRevealMagic` return,
`PROImporter` channel order), (b) **ported-but-unwired seams** (`checkVariable`, `damageInfoMap`
type mismatch, host game-checks), (c) **still-unported upstream sub-branches** (PST corpse
banishment, `ITM V1.1`, `SPL V2.0`, `GUISTORE` PC-change, `GUIOPTExtra` Cancel), and (d) **two
live host stand-ins** that hide engine mechanisms (GameControl drawing, hard-coded game flags).
Point (d) is the rule-13 class the project is most exposed to right now.

---

## P0 findings

### P0-1 · PSTOpcodes overlay uses the _slot-local_ colour refs instead of the `*Global` ones

**Port:** `packages/engine/src/plugins/PSTOpcodes/PSTOpcodes.js:694, 708, 743, 744, 788, 825`
**Oracle:** `plugins/PSTOpcodes/PSTOpcodes.cpp:695–697` (`fx_colorchange_ref = { "Color:SetRGBGlobal" }`,
`fx_colorpulse_ref = { "Color:PulseRGBGlobal" }`), `:840` (`fx_single_color_pulse_ref = { "Color:BriefRGB" }`)

`fx_overlay`'s PST arms pass `"Color:PulseRGB"` / `"Color:SetRGB"` as the effect ref, but upstream
resolves `Color:PulseRGBGlobal` / `Color:SetRGBGlobal`. The two families differ in _scope_: the
plain refs rewrite the actor's slot colour, the `*Global` refs rewrite the global colour mod
(`ColorChange` vs `ColorChangeGlobal` in `Actor`). Six arms diverge. Line 743 additionally
substitutes `Color:PulseRGB` where upstream uses `Color:BriefRGB` (a one-shot flash, not a pulse).
Behaviour is wrong for any PST spell using the overlay opcode (pain mirror, flame walk, shroud
family), and PST is the third target game.

**Re-verified by the parent** by reading both sides at the cited lines.

### P0-2 · The live host re-implements `GameControl::DrawSelf`; the engine's own is dead code

**Port:** `apps/game/main.js:1747–1863`; dead engine side `core/GUI/GameControl.js:753` (`drawSelf`), `:919` (`drawTrackingArrows`)
**Oracle:** `core/GUI/GameControl.cpp` `DrawSelf`/`DrawTrackingArrows`

The browser host draws the in-game control layer itself (party-position markers, path preview,
the selection feedback) and **never calls** the ported `GameControl.drawSelf`. Consequences
observed: `drawTrackingArrows` (the authored arrow tracking the `lastActor` target) and the
`ONSCREEN_TEXT` print are missing from the visible product, while the engine implementation
they _should_ be using accumulates no callers. This is exactly the rule-13 state the project
forbids — a host stand-in standing in for a ported mechanism — and it also means a whole
engine method has **no exercise path and no pin**.

**Re-verified by the parent:** `rg drawSelf apps/game` returns nothing; the only references to
`drawSelf`/`drawTrackingArrows` are inside `GameControl.js` itself.

---

## P1 findings

Ordered by slice. "Prior" marks a finding the 2026-12-02 sweep already raised and that is
**still** present (i.e. a verified regression backlog, not a new discovery).

### core-scriptable

| #   | Port                                                                 | Oracle                                      | Finding                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              |
| --- | -------------------------------------------------------------------- | ------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| S1  | `core/Item.js:475,483` ← `core/CombatDetails.js:85` ← `boot.js:3302` | `Interface.cpp:937–955`, `Item.cpp:254–289` | **Live `TypeError`.** `boot.js:3302` injects `actorServices.damageInfoMap = Object.fromEntries(damageInfoMap)` (a plain object) while `Item.getDamageOpcodesDetails` calls `damageInfoMap.get(...)`. Any weapon whose header carries an `fx_damage` feature throws on the record-sheet AC/to-hit path (`GUIScripts/GUICommon.js:142`, `GUIREC.js:559,762`). C++ has a single `multimap`. Actor-side callers use `damageInfo()` (a real `Map`) and are fine — so the two seams disagree. **Parent-confirmed.** Treat as P0-adjacent: it is a runtime exception, not a cosmetic drift. |
| S2  | `core/Scriptable/Actor.js:3105–3107`, `:4570–4573`                   | `Actor.cpp:3298–3301`, `:7294–7298`         | `svc().checkVariable` is **never provided** (absent from Actor's `svc()` defaults and from boot's `actorServices`), so two PST laws are silently dead (Morte_Taunt save malus, Dead_Truce +4 AC). `:3106` also passes `("Morte_Taunt","GLOBAL")` where the canonical seam is `checkVariable(sender, name, ctx)` (`GSUtils.js:2193`). A missing seam must log (rule 12) and must not silently answer "false".                                                                                                                                                                         |

### gui-core

| #   | Port                         | Oracle                                   | Finding                                                                                                                                                                                                                                                                                                                                                                                                                                                               |
| --- | ---------------------------- | ---------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| G1  | `core/GUI/Button.js:692–697` | `Button.cpp:517–532`                     | Parameter-name mismatch defeats a sub-branch: `onMouseEnter(point, event)` reads `event?.buttonStates`, but every caller passes `(event, drag)` (`View.js:443–446` → `mouseEnter(event, drag)`), so the second argument is the `DragOp` and `& GEM_MB.ACTION` is `undefined & …`. The upstream "focused + ACTION held ⇒ `ButtonState.PRESSED`" arm is **dead**. `onMouseLeave(event, drag)` directly below has the correct names — a copy slip. **Parent-confirmed.** |
| G2  | `core/GUI/Slider.js:143–160` | `Slider.h/.cpp` have **no** `OnKeyPress` | Invented `onKeyPress` that moves the knob on LEFT/RIGHT **and swallows the key**; upstream falls through `View::OnKeyPress → Window::OnKeyPress → ScrollView::OnKeyPress` (scrolls 10 px). This is a host convenience living inside the engine (rule 13), self-admitted in its own comment.                                                                                                                                                                           |

### plugins-importers

| #   | Port                                             | Oracle                                | Finding                                                                                                                                                                                                                                           |
| --- | ------------------------------------------------ | ------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| I1  | `plugins/PROImporter/PROImporter.js:190–191,298` | `PROImporter.cpp` (`Color::FromABGR`) | Projectile tint read as ARGB instead of ABGR ⇒ **red/blue swapped**, feeds `setColorMod(ADD)`. The existing pin uses `255,255,255`, which cannot catch a channel swap.                                                                            |
| I2  | `plugins/AREImporter/AREImporter.js:369–395`     | `AREImporter.cpp:1113–1117`           | PST `STATE_DEAD && MC_REMOVE_CORPSE` banishment absent (dead corpses never removed on area load). **Prior, still present.**                                                                                                                       |
| I3  | `plugins/ITMImporter/ITMImporter.js:274`         | `ITMImporter.cpp:349–357`             | Equipping features never stamped `SourceRef` / `SourceType = 1`, so item-borne effects cannot be traced back to the item (removal/dispel-by-source leaks). `SPLImporter` does it correctly — same port, two behaviours. **Prior, still present.** |
| I4  | `plugins/ITMImporter/ITMImporter.js:365`         | `ITMImporter.cpp:81–91`               | `ITM V1.1` still rejected — that is **every PST item**. **Prior, still present.**                                                                                                                                                                 |
| I5  | `plugins/SPLImporter/SPLImporter.js:289`         | `SPLImporter.cpp:77–88,127–146`       | `SPL V2.0` still rejected, and the V2 16-byte tail + `Flags \|= (Flags >> 8) & 0xc0` move are missing. **Prior, still present.**                                                                                                                  |
| I6  | `plugins/GAMImporter/GAMImporter.js:944`         | `GAMImporter.cpp:277–285`             | `savedLocations` is read for every game version; upstream gates it on `BG2 \|\| TOB`. Classic BG1/PST GAMs are parsed with an unsupported block. **Prior, still present.**                                                                        |

### effects-combat

| #   | Port                                                                        | Oracle                    | Finding                                                                                                                                                                                                                                                                    |
| --- | --------------------------------------------------------------------------- | ------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| E1  | `plugins/FXOpcodes/handlers.js:3166–3176`                                   | `FXOpcodes.cpp:6377`      | `fxRevealMagic` returns `APPLIED` where upstream returns `NOT_APPLIED`, so the effect never expires and re-glows on **every** stat refresh (`Actor.cpp:2767`); the explicit phase `0` is also omitted, and the comment says "op 0x78" when the opcode is `0xe1`.           |
| E2  | `plugins/FXOpcodes/handlers.js:2470`                                        | `FXOpcodes.cpp:2496–2497` | `fxBriefRGB` omits the explicit phase `0` ⇒ `GlobalColorMod` left unlocked and the flash phase not restarted (E1's sibling). **Prior, still present.**                                                                                                                     |
| E3  | `plugins/PSTOpcodes/PSTOpcodes.js:506`                                      | `PSTOpcodes.cpp:184–185`  | `fx_play_bam_blended` implements only the arm that upstream never reaches; the live `(Parameter2 & 1) → GetSequenceDuration` arm is missing ⇒ blended VVC lifetime wrong. **Prior, still present.**                                                                        |
| E4  | `core/EffectQueue.js:503,563,601,613,623,636,645,656,669,842,976,1501–1502` | various                   | ~11 stale/misplaced `File.cpp:NNNN` cites (e.g. `RollDispelChance` cited `:2167`, actually `:1713`; `HackColorEffects` `:2472` vs `:2173`). **Bodies verified correct; the cites are not.** Rule 1 says the cite is part of the port's value, so a wrong cite is a defect. |

### guiscripts-host

| #   | Port                                                              | Oracle                                             | Finding                                                                                                                                                                                                                                                                                             |
| --- | ----------------------------------------------------------------- | -------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| H1  | `apps/game/gui-window.js:695–705`                                 | `GameCheck` (`boot.js:4759`, same file `:447–470`) | `hudServices` **hard-codes** `isBG1/isIWD1/isIWD2/isPST=false, isBG2OrEE=true, gears=true, hasHOW=false` while the same file derives them from `GameCheck` elsewhere. Two seams disagree, so the HUD would claim BG2:EE laws on a PST/IWD2 install (rule 15).                                       |
| H2  | `GUIScripts/GUIJRNL.js:136–140`                                   | `GUIJRNL.py:46`                                    | The port "restores" the journal `Section` **after** binding the radio buttons, so the bind overwrites it: the window reopens on the last-visited section, upstream always opens on Quests. The nearby comment mis-quotes the oracle.                                                                |
| H3  | `GUIScripts/GUISTORE.js` (no `PreviousPC`)                        | `GUISTORE.py:990–1008`                             | The whole PC-change law is unported: four index resets, `UnselectBag`, `CloseRighthandStore`, `UnselectNoRedraw`. Switching the active PC inside the store window leaves stale bag/table state.                                                                                                     |
| H4  | `GUIScripts/GUIOPTControls.js:110–121` + `GUIOPTExtra.js:305,662` | `GUIOPTExtra.py:69–101`                            | Done and Cancel share one handler, so **Cancel writes the config** for the Hidden-options / Enhancements pages. **Prior, still present.**                                                                                                                                                           |
| H5  | `GUIScripts/PaperDoll.js:125`                                     | `PaperDoll.py:158–161`                             | `CENTER_PICTURES` applied unconditionally; upstream applies it on **IWD2 only**. **Prior, still present.**                                                                                                                                                                                          |
| H6  | `platform-web/src/save-filesystem.js:449–468`                     | — (host law)                                       | Slot delete resurrects files: `#refresh()` reassigns `this.overlay` _before_ the `this.overlay === draft` guard at `:452`, so the guard is dead and `state` is rebuilt from the already-published manifest. The draft-delete guard is therefore untested-by-construction. **Prior, still present.** |
| H7  | `platform-web/src/input.js:71–73`                                 | — (rule 21)                                        | Raw event queue **unbounded**: producer on every mousemove/keydown, consumer only in `pollEvents()`; no cap, no drop log. A background tab or a stalled loop grows it without bound. **Prior, still present.** (same finding as J3)                                                                 |
| H8  | `GUIScripts/InventoryCommon.js:436–444`                           | `InventoryCommon.py:709–723`                       | Amount window: the PST/demo StrRefs (1403/4196, 84/103) are missing, and the IWD2 edit resize is absent — the BG2:EE path is fine, the other two games get BG2 text.                                                                                                                                |

### js-sanity (JS-only hazards)

| #   | Port                                                           | Finding                                                                                                                                                                                                                                                                                                                                                                                                                                                                          |
| --- | -------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| J1  | `core/Logging/MainLogger.js:361`                               | `(env ?? globalThis.process?.env)?.GRB_LOG_LEVEL` — the engine reads a **host global** (rule 14). It has the `env` injection parameter, so the fallback is pure convenience; it also makes the Node and browser default log level differ, and it is invisible to the purity gate. **Parent-confirmed.**                                                                                                                                                                          |
| J2  | `scripts/engine-purity.mjs:126–132, 33–92`                     | The purity gate itself has five holes: comments are exempt from every `FORBIDDEN` needle (rule 14 forbids browser concepts in comments too); the match is a substring test defeated by `?.` (this is exactly how J1 passes); there is **no `node:`-import check** despite rule 4/13; `PROSE` misses `navigator`/`window`/`setTimeout`/`fetch`/`Blob`/`Worker`; and neither element ids nor `title=` are checked. So "0 errors / 0 warnings" is a weaker statement than it reads. |
| J3  | `platform-web/src/input.js:74`                                 | Unbounded raw event queue (J3 = H7).                                                                                                                                                                                                                                                                                                                                                                                                                                             |
| J4  | `apps/game/main.js:668, 836, 1140, 2248`                       | `.catch(() => "")` ×4 swallows failed TLK prefetches with **no `mainLogger.event`** (rule 12); `:836` then proceeds to log an "empty" dialog line as if the prefetch had succeeded — a silent failure that fabricates a value.                                                                                                                                                                                                                                                   |
| J5  | `boot.js:1183–1236` **vs** `core/Resources/tilesets.js:34–131` | **Two live ports of `TISImporter::Open` + `GetTilePVR`** (rule 11): two caches, double parse per area, and two different dedup keys for the same missing PVRZ page. The comments at `tilesets.js:20–24` and `AreaView.js:121–122` claim it is "the port's one place" — false, and a duplicate decoder is the exact failure mode rule 4 was written against.                                                                                                                      |

---

## P2 findings (condensed, by theme)

Full text and cites in the per-slice notes. Themes:

- **Invented constants / alternative mechanisms.** `Game.js:877–888, 911–912` private
  `#restHealOnly` instead of upstream's `"Heal Party on Rest" = 99` dictionary sentinel;
  `Game.js:957–963` only the `Actor*` overload of `GetSelectedPCSingle` exists (the int form has
  no home, so a GUIScript asks for a party id and gets an object); `Actor.js:1475–1486`
  re-implements `Interface::GetConstitutionBonus` inline, including an invented
  `RULES_3ED → 0`; `Item.js:462` hard-codes opcode `9` where `Item.cpp:233` resolves
  `Color:PulseRGB`; `Door.js:420–424` hard-codes `& 207` for `NOTDOOR = ACTOR|AREAMASK`
  (`Searchmap.js:29–42` exports neither composite); `TextArea.js:266–273` hard-codes the
  `TA_LB_*` colours instead of `displaymsg->GetColor(...)`, duplicating the values already in
  `data/unhardcoded/{shared,bg2,bg2ee}.js` — so a future PST/IWD2 table can never reach it.
- **Silent / unlogged edges (rule 12).** `Rest.js:42–45` + `Game.js:769–772` skip the last alive
  PC(s) with a bare `continue`; `SaveGameIterator.js:79–84` turns a short chapter read into
  chapter 0; `SPLImporter.js:34–40` silently no-ops the `splspec.2da` remap without `gameData`;
  `TlkOverride.js:29–30` carries two self-declared `TODO(unverified)` and `Init` throws where the
  oracle returns `false`.
- **Bounds / typing.** `Game.js:1027–1031` `crtable[level-1][c-1]` throws where upstream does an
  OOB read; `Game.js:1556–1559` `checkBored` lacks the empty-party guard its sibling has;
  `Game.js:1715–1717, 2031–2033` `get/setFamiliar` unguarded on the 9-slot array;
  `Core.js:126–147` `personalLineDistance` drops `Math.fround` (C++ stores `float_t`).
- **Loop/memory (rule 21).** `PathFinder.js:161` drops upstream's `|dx|≤0.333 && |dy|≤0.333`
  bail-out (`PathFinder.cpp:145`), so with `roundAway()` a sub-0.5 px step makes no progress and
  `tries` only advances on the blocked arm — a **latent unbounded loop**;
  `EffectQueue.js:1536–1538` `continue`s on an out-of-range IDS table where upstream's
  `default: break;` still adds the bonus; `MapControl.js:92–112` allocates a fresh
  `Int32Array` (~1.2 MB) every frame on an animated control; `boot.js:1064–1170` per-area
  `areas/searchmaps/weds/tilesets` caches are never evicted on area change (growth axis =
  areas visited; upstream keeps one map, `Game.cpp:67`).
- **Wrong-branch drillings.** `bonusAgainstCreature`, `Button`/`Window` dead paths
  (`Window.js:730–737` adds a `isDisabled()` branch upstream lacks, so a tracked disabled control
  loses its release; `Window.js:826–828` calls `onMouseUp(point)` with no event, producing a
  Click key that never matches `ACTION_DEFAULT_KEY`), `TextArea.js:462–492` an extra
  `scrollview.update()` _before_ `setFrame` changes the frame's `ScrollDelta` arithmetic,
  `TextContainer.js:199–211` an added row-skip that upstream represents as an empty region,
  `WindowManager.js:907–912` `orderFront/orderBack` on an empty list silently "succeeds" where
  upstream asserts.
- **Importer robustness.** `PLTImporter.js:56–60` forces pure-green entries transparent (oracle
  keys only `A=0`); `TISImporter.js:263–298` decodes _any_ non-`TIS V1  ` signature as headerless
  tiles (oracle logs + refuses) and throws on a non-`0x1400` section length; `WAVReader.js:89,169–186`
  splits channels by 4096 _samples_ instead of 4096 _bytes_; `KEYImporter.js:~383` duplicate
  `(resref,type)` last-wins in `parseChitinKey` vs first-wins in `open()`/`emplace`;
  `DirectoryImporter.js:184–197` linear scan + per-key `toLowerCase()` on the hot resource path;
  `SAVImporter.js:86–89` retains every entry's compressed bytes (incl. AREs, which upstream never
  reads).
- **Doc/prose truthfulness.** `TISImporter.js:106–113` comment contradicts the code;
  `BMPImporter.js:194–211` asserts an upstream signed-mask bug that does not exist;
  `WEDImporter.js:287–289` says door polygon offsets are relative when they are absolute; cite
  drift at `boot.js:3061,1627` (`Interface.cpp:1145` is `SetScreenSize`; the real target is
  `:1148`).
- **Hygiene.** 26 unused imports across 12 files (`biome.json:57–59` disables
  `noUnusedImports`); `platform-web` has **two live renderers** (`canvas-video.js`,
  `pixi-video.js`) behind one `SDL20VideoDriver` contract, so every blit fix must be made twice
  with no parity test between them; `apps/game/gui-window.js:396–414` `HOST_VIEW = {}` truthiness
  stand-in for `WIN_INV/WIN_STORE/WIN_RECORD`; `GUIOPTControls.js:110–111` never registers the
  `OPTHELP` alias that `GUIOPTControls.py:133–140` relies on; `MenuWindow.js:376` `BitOp.OR` where
  `MenuWindow.py:212` is `OP_SET`; `Interface.js:4282` `updateTimers(time = Date.now())` default
  bypasses the installed clock its own comment says both ends must share (latent two-clock);
  `CombatInfo.dump()`/`ToHitStats::dump()` unported (debug only).

---

## Prior-sweep status (2026-12-02 report → now)

**Fixed since that report** (verified in this round): P0#1 `Actor.js` `hitter?.type` → `.Type`
(`:5833`); P0#3 gamepad numeric switch + `super` default (`GameControl.js:1614–1626`);
P0#4a–d `GUISTORE` binds/TopIndex and `ButtonState.ENABLED` (`Button.js:76–86`); P0#5a/b
`GUIINV` colour-picker `pc` and 0-based slot 0 (`InventoryCommon.js:351`); P0#6a/b dual-class
priest spells (`DualClass.js:414–433`) and the kitted prof caps; `WeaponIneffective` speaker;
`DamageBonusModifier2` naming; 3ed `hasFeat` names; defender-hand `weaponInfo`;
`IMM_GUARDIAN` default; `PCStatStruct` case sensitivity; unwired Actor combat seams; GAM
bestiary; ARE PST `AUTOMAP_INI` dword; TLK `hasAltTLK`; WAV `read_samples`; MOS V1 dimension cap;
`window.isOpaque()`; GUIOPT video-persist; `LevelUp.makeEscape`; `platform-node` EEXIST;
`boot.js` gametime fallback warning.

**Disproven by re-reading the oracle** (recorded so they are not re-chased): P0#2
`getPC(onlyAlive)` — `Game.cpp:229–236` does `--slot;` on _every_ element, so dead PCs **do**
consume slots; the current JS and its comment are faithful, and the 2026-12-02 claim was wrong.
Also disproven: `fx strPre` STREXTRA tail (unreachable upstream, `FXOpcodes.cpp:2348–2350`);
BMP `normShift` and TIS `pvrzName` (both dominated by the oracle _and_ by retail data);
"Window culling/hit-test diverge". One inherited verification line is itself wrong:
`grb-tmp/audit-imp-misc.md:34` blessed "FromABGR R@16/G@8/B@0", the inverse of
`RGBAColor.h:83–86` — do not trust it.

**Still open from that report** (all re-confirmed here): PST corpse banishment, `ITM V1.1`,
`ITM SourceRef`, `SPL V2.0`, GAM `savedLocations`, `Reveal:Magic`/`BriefRGB` phase,
PST blended BAM duration, PST overlay refs (now P0-1), `GUIOPTExtra` Cancel-saves,
`CENTER_PICTURES`, `MenuWindow` `OP_SET`, web input queue, save-delete resurrection.

---

## Sanity / compatibility judgement

- **Sanity (does it run?)** 5 745/5 745 non-skipped tests pass under the memory guard at
  1.80 GiB peak; no unbounded loop was found whose progress is unprovable (274 `while`,
  12 `for(;;)`, 18 `do…while` inspected; the PathFinder random walk is bounded by
  `tries > 16` ≡ `RAND_DEGREES_OF_FREEDOM`, and `Rest.js`'s theoretical hang is upstream-identical
  per `Scriptable.cpp:1243–1245`). Caches are explicitly bounded (`block-cache` LRU, log history,
  `PathFinderScheduler` snapshots, `preparedViews`). 76 engine `catch` blocks: none empty.
  The exceptions found are S1 (a real `TypeError`) and the latent PathFinder/P2 loop, plus the
  duplicate TIS decoder (J5) which is a correctness-and-cost problem rather than a hang.
- **Compatibility (other games).** The BG2:EE path is the best-exercised. Everything that
  diverges from upstream _for other games_ is now named: PST (`ITM V1.1`, `SPL V2.0`, overlay
  refs, corpse rule, blended BAM, `checkVariable`), classic BG1 (`GAMImporter` saved locations,
  `GUILOAD` chapter prefix, `MenuWindow` `OR`/`OP_SET`), IWD2 (`CENTER_PICTURES`,
  `InventoryCommon` resize, `aiPress` vs `updateMenuWindowControls`). None of these is
  structural: each is a missing branch, so the generic-engine requirement (rule 15) still holds
  by design — it is the _branches_ that are missing, not the seams.
- **Portability.** Engine purity holds at runtime (no `node:` imports, no DOM globals) but the
  claims made about it are weaker than they read: J1 (host global) and J2 (gate holes) mean the
  gate is not yet a proof.
- **Truthfulness of the documentation.** Two classes of drift: stale `File.cpp:NN` cites (E4,
  boot cites) and **comments that assert the opposite of the code or of the oracle** (H2, J5's
  "one place", `TISImporter:106`, `BMPImporter:194`, `WEDImporter:287`, `Game.js:288`'s
  near-miss now corrected). Since the cite _is_ the port's evidence (rule 1), this class is
  worth a mechanical check rather than another manual sweep — see the proposals below.

---

## Proposals (not implemented this round)

1. **Fix S1 first** (one-line seam type: keep `damageInfo` the `Map`, delete the
   `Object.fromEntries` alias or make `Item` use the same getter) — it is the only finding here
   that throws at runtime — then P0-1 and P0-2.
2. **Close the purity gate's five holes (J2)** and re-run it: a gate that cannot see
   `globalThis.process` is why J1 survived three sweeps.
3. **Make the duplicate TIS/PVRZ port (J5) one port** and delete the `boot.js` copy, per rule 13's
   port → promote → delete order.
4. **Add a mechanical cite check** to `scripts/`: for every `File.cpp:NNNN` in engine comments,
   assert the file exists, the line exists, and (where cheap) that the line's text contains the
   symbol named in the comment. That converts the E4/cite-drift class from a manual-sweep cost
   into a per-commit gate.
5. **Pin each P0/P1 fix with a unit test** (rule 8): PST overlay colour family scope, PST/BG2
   item+spell version acceptance, `PRO` channel order with a non-grey tint, `GUIOPTExtra` Cancel
   not writing config, `GUIJRNL` section restore, `GUISTORE` PC change, `Button.onMouseEnter`
   pressed-on-focus, `fxRevealMagic` return code + phase, web-input queue cap.
6. **Add the recurring shapes of this round to `lessons-learned.md`** (rule 17): (a) parameter-
   name drift between a virtual's declaration and its callers kills a branch silently — pin the
   hover/press state machine; (b) a seam injected in one shape and consumed in another
   (`Map` vs plain object, `Actor*` vs id) is a `TypeError` waiting for its first caller — give
   both ends one test; (c) `*Global` vs slot-local colour refs (and generally any
   `fx_*_ref` pair) must be copied by _name from the C++ table_, never by memory.

---

## Coverage gaps

Read-and-verified-clean is asserted only for the files listed in each slice note (the parent
report's [Verdict](#verdict-at-a-glance) tables are the machine-diffed subset). Explicitly **not**
audited — do not treat as clean:

- `Actor.js` remaining ~7 900 lines (spellbook, feats, animation/drawing, item paths,
  `PerformAttack` internals); `Movable.js` (`DoStep`/`ScheduleFindPath`/`RandomWalk`/bump family);
  `LevelUp.levelUpActor`/`reactivateBaseClass`; `SaveGame.js`/`SaveGameMgr.js`/
  `SaveGameAREExtractor.js`/`CombatInfo.js`/`OverHeadText.js`; most of `GameData.js`; `WorldMap`
  encounter/reachability; `Spellbook.js`; the remaining ~5 000 `FXOpcodes` handler bodies
  (25 sampled in detail); per-entry `AF_*` flags of actions/triggers.
- GUI: `WorldMapControl.js`, `TextSystem/GemMarkup.js`, `ViewInterfaces.js`,
  `GameControlDefs.js`, `InterfaceConfig.js`, and the bulk of `GameControl.js`/`Interface.js`.
- Importers: `PNGImporter`, `OGGReader`, `FNTImporter`, `TTFImporter`, `BMPWriter`, `WMPImporter`,
  `2DAImporter`, `BIFImporter`.
- Hosts: `apps/game/harness/*` paths beyond their cite law; `packages/sdl` beyond the driver
  spot checks.
