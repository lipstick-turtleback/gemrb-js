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
[2026-12-03 to 2026-12-06 (r1748)](archive/decisions-2026-12-03-to-2026-12-06.md) holds the sweep and wave-13/early wave-14 entries. Append new decisions at the end of this file.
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

## 2026-12-06 · r1749 — wave-14 batch B1: the dead DI wiring comes back to life

The nine rows of batch B1 (`audit-parity-wave14-2026-12-05.md` §10) shared one shape: a law ported
correctly, handed to a provider that does not exist, with a pin that could not see it. Each is now
wired to its owner, and each pin exercises the real body.

- **`Actor`'s `avprefix.2da` statics (S1-01, P2).** Upstream keeps `avBase`, `avStance` and
  `avPrefix` as _file-statics_ (`Actor.cpp:252–259`) filled once by `InitActorTables`
  (`:2247–2270`). The port read them as instance fields nothing assigned, so `newAnimID` was
  always 0 and `UpdateAnimationID` returned 1 on its first guard — the sex-change avatar bump and
  `GemRB.FillPlayerInfo`'s `-1/-2/-3` error arms were unreachable. They are module state again
  (`applyAvatarTables`, one pass from boot right after `skillsta`) and the pin drives the real
  table shape instead of injecting fields. Lesson for the rest of the wave: a DI default that is
  not the owning law, and a pin that stubs the method it verifies, both hide exactly this.
- **`getSkillStat` / `pcf_stat` / `hasPlayerClass` / `SetBaseAPRandAB` (S1-02…S1-05).** The first
  reads the module `skillStatsTable`; the second asks the EffectQueue's own
  `hasEffectWithParam` instead of a `svc()` key that never existed; the third and fourth now
  delegate to the actor, like every sibling gate in the same literal.
- **`GSUpdate` has no "advanced" without a clock (S2-04).** `timer?.update?.() ?? true` reported
  success when the seam was absent, so `UpdateScripts` ran on frozen time and began the next
  round. A missing seam now logs and returns `false` (upstream cannot reach the state at all).
- **`InitAudio`'s steps are live laws (S2-07).** Boot had three of the five inline: it called
  `readSoundChannelsTable` directly, built the `MUSImporter` and called `setMusicMgr` itself, and
  parsed `resdata.ini` in place. All three now go through their law —
  `initAudioSoundChannels`, `initAudioMusicManager({ makeMusicMgr })` (the `MUSImporter` _is_ the
  MusicMgr upstream, `MUSImporter.h:29`, so the holder is real) and `initAudioResdata`. The split
  of `InitAudio` across boot phases stays the recorded r1185 deviation; what changed is that every
  step is reachable. Port addition: the resdata INI holder is a small object whose `data` is the
  parsed INI (C++ keeps a `DataFileMgr*`), and `initAudioResdata` now reads `seams.hasFeature`
  like its siblings so it can be driven by injection.
- **`GameControl` obeys its own view law (S5-01, S5-07).** Key-scroll cancellation asks the
  inherited `View::IsReceivingEvents` (not a service key nobody supplies), and `UpdateCursor` runs
  unconditionally as `WillDraw` does (`GameControl.cpp:419`).
- **Runtime core seams are filled and reported (S6-03).** `ScriptRuntime` now calls the new
  `fillCoreSeams`, which copies the `core->` stand-ins the game's service bag can answer
  (`displaymsg`, `gameData`, `gameControl`, `timer`, `dialogHandler`, `ambientManager`,
  `autopause`, `checkItemType`, `generateAction`, `timeStruct`, `playDefaultSound`) and logs the
  ones still absent once per construction (rule 12). `addXPCore` no longer drops the experience
  line silently when `displaymsg` is missing — it logs a WARNING naming the strref.
- Two pins were rewritten rather than patched, because they asserted the dead shape:
  `r1575-actor-updanimationid` (instance fields) and `batch62`'s `GetSkillStat` (same field), and
  `log-sites`' ACTIONS filter now matches its own name (the MESSAGE line) so the new DEBUG
  seam note is not counted as a trace.

## 2026-12-06 · r1749 — wave-14 batch B2: the Python module surface is really 278/278

Wave 13 recorded this as fixed three ways (the archive row, the r1735 decision entry, and an
"oracle-gated" test) and wave 14 found two independent slices disagreeing: `PY_BINDINGS` held 211
of the oracle's 278 names, and the test's family filter skipped exactly the 67 that were missing.
No behaviour was ever absent — each of the 67 resolved to a live `guiScriptSvc` seam under the
port's camelCase spelling.

- **The 67 are aliases now.** `PY_BINDINGS` uses the mechanism the table already had: a string
  entry names the seam, and `installPythonBindings` installs a forwarding wrapper under the
  upstream name. So `GemRB.DisplayString`, `GemRB.GetVar`, `GemRB.ExecuteString`,
  `GemRB.CreateCreature`, `GemRB.SaveGame`, … all work the way a script written against the real
  module expects, and the table is 278/278.
- **The test asserts the whole table.** `r1720-python-bindings-gui.test.js` no longer filters to
  the `Button_/Control_/View_/Table_/Window_` families — it parses all 278 `METHOD(...)` rows and
  fails on any absent name (empty `PENDING`). Its alias-resolution check now validates every
  string entry against a real `boot.js` seam definition instead of three stub keys on the local
  facade.
- **The booted facade is the authoritative pin.** `r1749-wave14-b2-bindings.test.js` boots BG2:EE
  and asserts all 278 names are callable on `eng.guiScriptSvc()`, plus one forwarding call
  (`GetPartySize`). A source-level census is not enough here: the facade is assembled at boot, and
  that is exactly how the claim stayed wrong for a round.
- **The ledger row follows.** `port-manifest.done.json`'s GUIScript row now records
  `functions: 291` and `round: 1749` with a note naming what the count covers, closing the
  wave-13 archive's "291" against the live `13`.

## 2026-12-06 · r1750 — wave-14 batch B3: the two gameplay P2s (movie controls, shift-cast type)

- **`MoviePlayer::Play` installs its control overlay (S2-02).** The port had the
  `MoviePlayerControls` class but `play(win)` never created it, so every movie was unskippable:
  no key reached `OnKeyPress` and no click reached `OnMouseDown`. Now `play(win)` builds the
  overlay, sizes it to the window, adds it as the window's front subview and focuses the window
  (`MoviePlayer.cpp:41–45,73`), and removes it in a `finally` (`:94`) so an early exit or a
  throwing decoder cannot leave a view that keeps eating the next window's keys. The class is the
  `View` upstream declares (`MoviePlayer.h:104–122`) — that is what makes the window's own
  `SubviewAdded` focus it (`Window.cpp:88–89`: "MoviePlayer at least relies on this") — with
  `DrawSelf` empty, `OnKeyPress` ('s' toggles the subtitles, anything else stops) and
  `OnMouseDown` (stop). `OnKeyPress` takes the keyboard event, not a bare keycode, so the two
  older pins now pass `{ keycode }`.
  Deviation kept: the drawing/subtitle buffers still arrive from the video seam instead of
  `VideoDriver->CreateBuffer` (host raster, documented in the file header); a caller that passes
  no window at all still plays the frames but logs the unreachable controls (rule 12).
- **The shift-cast hands `PrepareSpontaneousCast` the book-type index (S6-01).** Python passes
  `Spell['BookType']`, set from `UnshiftBookType(Type)` (`ActionsWindow.py:1102–1117`), and
  `GUIScript.cpp:11161–11167` shifts it back (`1 << type`). The port passed the already-shifted
  mask, so a priest's shift rebuilt spellinfo from the wizard book: the lookup missed, the arm
  logged "did not resolve to a spellinfo row" and recast the original spell. The call now passes
  `spell.bookType`; `spellPressed` still receives the mask, exactly like `SpellIndex + 1000 * Type`.
- **BG2:EE cannot exercise the arm, so its pin supplies the tables.** The retail install sets
  `clskills.2da` SPONCAST to `*` and ships no `sponcast.2da` (the demo install's GemRB data is the
  only place the mechanism is live), so `r1750-s6-01-shift-cast.test.js` boots the real action bar
  and installs the minimal `clskills`/`clastext`/`sponcast` set in-process. The pin fails on the
  old code (`actual: 1`, the priest mask) and passes on the index.

## 2026-12-06 · r1751 — wave-14 batch B4: the rule-21/12 debt

- **The GemRB.log sink is a real stdio stream (S2-01).** Upstream opens `fopen(path,"wb")` and
  every `fwrite` lands at the file position, so `fflush` writes only the pending buffer
  (`Logging.cpp:98–118`, `Logger.cpp:48–60`). The port kept the whole session in one string and
  re-wrote the file on every message — O(n²) sync I/O and an unbounded retention. The sink now
  queues the pending chunks and flushes them through a new platform operation,
  `appendFileSync` (`core/System/VFS.js` + `MemoryFilesystem` + `platform-node` +
  `platform-web/save-filesystem`), so the file is written once at open and then appended.
  Deviation: `fwrite` is a libc call upstream, while the port's filesystem contract had only
  whole-file writes; the append is the thinnest seam that plays `FILE*`. A host without it logs
  the refusal and the bytes stay pending for the next flush (rule 12).
- **Every memo map outside the resource cache is bounded (S2-03).** `wrapped` (one `Table`
  wrapper per 2DA, 256) and the GUI family-probe cache (256) go through the new
  `rememberBounded`. Evicting a wrapper is safe because `peekTable` re-reads and re-parses on a
  miss: an eviction costs one read, never correctness — the same argument the resource cache's
  `remember` makes. Without the bound the wrapper map also defeated the parsed-table cap by
  keeping evicted tables reachable.
- **The `Rest|HealAll` loop's progress is the copies it casts (S3-01).** Upstream's
  `DirectlyCastSpell` spends one memorized copy per cast, which is what makes `HaveSpell` go
  false; the port trusted the injected cast seam to do that, so a `splspec.2da` row with a 0
  heal estimate could spin forever. The arm now counts the copies across the book's types (the
  same `CountSpells` the single-target branch reads) and stops there, logging when copies are
  still held (rule 12).
- **`fx_ac_vs_damage_type_modifier` reads the inventory unconditionally (S4-04).** As
  `FXOpcodes.cpp:983–991` does: the optional chains turned a stub target into a silent
  generic-AC bonus. The pin also records that the two-handed arm is _dead upstream_ — `SLOT_MELEE`
  is -1 (`Inventory.cpp:31`), so `slot > 0` never holds — rather than "fixing" it.
- **The two mandatory core globals are named when absent (S4-05).** `Time.defaultTicksPerSec`
  and `Game::GameTime` still fall back to 15 and 0, but `ticksPerSecond`/`coreGameTime` log once
  what that means (a missing clock makes tick damage fire every cycle). Nine sites in the
  FXOpcodes handlers now go through them.
- **`ScriptRuntime` declares the seams its bodies read (S6-03).** `gameData`, `displaymsg`,
  `hasFeedback`, `gameControl`, `timer` and `playDefaultSound` are constructor options with
  explicit fields, so a runtime built outside `boot.js` reads `null` instead of `undefined`.
  `fillCoreSeams` keeps its inventory at DEBUG: boot patches the late seams _after_
  construction, and a warning there would fire on every healthy boot — the bodies that actually
  drop behaviour log on their own (as `addXPCore` does since r1749).

## 2026-12-06 · r1752 — wave-14 batch B5 (part 1): the ARE writer's header and door sounds

- **The header layout is `PutHeader`'s, field by field (S3-03, S3-04).** `InfoPointsOffset`,
  `EntrancesOffset` and `VerticesOffset` are written unconditionally — upstream prints them
  without a count test (`AREImporter.cpp:1830,1832,1838`) while the counts keep
  `Count ? Offset : 0` where upstream has it. The `0xe4` RestHeader block likewise always exists:
  `RestHeader = headersize; headersize += 0xe4` runs before any count is known
  (`:1696–1697`) and `PutHeader` writes that offset straight through (`:1867–1868`); an area
  with no rest header gets the zero/`0xffffffff` block a fresh area carries. PST's automap fill
  is the one feature-gated field: an extra `0xffffffff` dword between RestHeader and the note
  table, which also shrinks the reserved tail from 56 to 52 bytes (`:1869–1874`). It is written
  only when the area has `AUTOMAP_INI`, because without the feature the note table follows
  RestHeader directly — an unconditional write would shift every later offset by four (the
  first attempt did exactly that and the trap table landed outside the file).
- **Door sounds are sanitised against the four door rows only (S3-06).** Upstream reverts a
  written `OpenSound` to empty only when it equals `defaultSounds[DEF_HOPEN]` or
  `[DEF_OPEN]`, and a `CloseSound` only for `DEF_HCLOSE`/`DEF_CLOSE` (`:1930–1941`). The port
  blanked any ref that appeared anywhere in defsound.2da, so a door whose sound was a legitimate
  non-door default lost it on save.
- **Pins.** `r1752-are-writer.test.js` covers the three laws directly (an empty area's offsets and
  rest block, the automap dword at header offset `0xc4` with the feature and `noteOffset` 0
  without it, and the door-sound pair). Two existing pins moved with the law: the ar0100
  round-trip now expects the always-written empty rest block, and the INFOPOINT_DIALOGS size
  assertion counts the extra `0xe4`.

## 2026-12-06 · r1753 — wave-14 batch B5 (part 2): the V9.1 body, PST flags, outline deviation

- **The V9.1 writer writes a V9.1 body (S3-02).** Three differences from V1.0, all read from
  `GetStoredFileSize`/`PutHeader`/`PutActors`: the header is 16 bytes longer
  (`headersize = static_cast<int>(map->version) + 0x11c`; `AREVersion::V9_1` is 16,
  `AREImporter.cpp:1690`) and those bytes hold OrigAreaDifficulty + 12 reserved (`:1825–1830`);
  an actor stub's tail is the SCR_AREA script + 120 reserved bytes instead of the alternate name
  - 96 (`:2272–2280`, mirrored on read at `:1090–1099`); and a door's flags are written through
    `FixIWD2DoorFlags(flags, true)` (`:1893–1896`) to undo the reader's `false` mapping
    (`:842–844`). The first attempt padded 100 bytes instead of 12 (`ByteWriter.pad` counts bytes,
    not a target offset) and the probe caught the header at 332 instead of 300.
- **PST's animation flags are remapped on load (S3-11).** `AdjustPSTFlags`
  (`AREImporter.cpp:1637–1676`) is a _different_ flag vocabulary, not a tweak — the source
  comment warns that mixing them "tends to break things (like stopping early, hiding under FoW)".
  With `AUTOMAP_INI` the parser clears everything, forces `A_ANI_SYNC`, keeps Active and maps
  PST's BLEND/NO_WALL bits to BlendBlack/NoWall, while the raw value stays in `originalFlags`
  because `PutAnimations` resaves `(originalFlags & ~Active) | (flags & Active)`
  (`:2300–2302`) — a merge the export side already had.
- **Two outlines stay guarded, and now say so (S3-05).** Upstream constructs a `Gem_Polygon` for
  any non-zero outline count, but the constructor asserts at least three vertices, a valid bbox
  and `BBox.h >= 1` (`Polygon.cpp:14–25`): malformed retail data would abort it. The port keeps
  the container/door and drops only the unusable outline — the same `{rasterize:false}`-style
  shape the WED reader took in r1741 — and both sites now carry the DEVIATION comment.
- **S3-10 is disproven, not fixed.** `PutTiles` writes `WriteDword(0)` for both tile index fields
  with the comment "can't write tiles, otherwise now we should write a tile index"
  (`AREImporter.cpp:2493–2506`), and `GetTile` reads the indices only to discard them
  (`:1415–1430`). The port's writer matches; the row moves to the archive marked `disproven`.

## 2026-12-06 · r1754 — wave-14 batch B6: the stale-cite and deviation-record drain

- **The opcode headers describe the real scope, and the ledger follows them (S4-06).** All three
  plugins registered every active `EffectDesc` row already (`FXOpcodes.cpp` 375, `IWDOpcodes.cpp`
  113, `PSTOpcodes.cpp` 25 — the wave-14 census §4.1 found 0 missing), but their headers still
  advertised "the first batch/slice" and "the remaining handlers land in subsequent slices", and
  the ledger percentages (99/99/80 %) measured the registered rows against _active names_ only.
  Left alone that reads as "almost done" while a third of each file is unmirrored. The labels now
  state both facts: registration completeness (375/375, 113/113, 25/25) and the whole-file ratio
  the percentage means (375/666, 113/224, 25/44 → 56 %, 50 %, 57 %). The realistic LOC-weighted
  progress figure moved 95.3 % → 91.4 % in the same regeneration: the honest number, not a
  regression. Pin: `r1754-wave14-b6.test.js` asserts each builder's table size and that every row
  carries a callable handler — dropping one `makeEffectDesc` line fails it (mutation-checked).
- **`NullSound` is a port, not a replacement (S2-08).** The `none` audio driver was ported
  (`CreatePlaybackSource`/`CreateStreamable`/`LoadSound` return the null handles, so every caller
  keeps upstream's accepts-and-drops contract) and pinned by `r1740-nullsound.test.js`, but the
  ledger row still said `kind: replaced` — the label was the only defect. It is now
  `kind: port · status: verified · 100 %`, so `port-files.md` and the module header agree with the
  code. No behaviour changed.
- **A short `SliceStream` records its deviation instead of claiming zero-fill is upstream (S2-11).**
  `SliceStream` `malloc`s `size` bytes and `Read`s what it can, so a short parent leaves the tail
  _uninitialized_ (`SlicedStream.cpp:86–95`); the old comment claimed upstream "stays zeroed". The
  port keeps its deterministic zero-fill — and now says DEVIATION out loud — plus the rule-12 log.
  Pin: `r1754-wave14-b6.test.js` (32-byte slice of an 8-byte parent → full-size zero body and the
  `SliceStream: 32 bytes at 0 are not available` line; a complete read stays silent).
- **`FindPath`'s scratch storage is cited where it lives (S3-07).** The `TODO(unverified)` is gone:
  the module-scope `searchState` is `PathFinder.cpp:100–131`, the per-search reuse
  (`open.clear()`/`reserve`/generation bump) is `:347–366`. Pin: two searches keep the same
  `isClosed`/`parents`/`distFromStart`/`genOf`/open-set objects and only bump `searchGen`, so a
  future "allocate per call" refactor fails instead of quietly re-introducing the clearing.
- **Three documentation-only rows (S3-08, S5-10, S6-08).** The ARE writer's block comment now
  describes what it writes (V1.0 + the V9.1 body, tiles/notes/variables/doors/traps/ambients/
  songs/rest header/explored bitmap, and the two tile-index fields left 0 exactly as `PutTiles`
  does), `DrawCursor`'s cite spans `WindowManager.cpp:499–529` with `assert(cur)` at `:520`, and
  the three `GameScript/{Objects,Actions,Triggers}.js` placeholders are redirect stubs that name
  their real home (`ScriptLinks.js` / `ActionLinks.js` / `StatTriggerLinks.js`). Behaviour for all
  three was already pinned (`r1752-are-writer.test.js`, the GUI cursor tests, the script-link
  tables); the defect was the text.

## 2026-12-06 · r1755 — wave-14 batch B6 (part 2): cites, the font atlas, GameControl, GUI records

- **Cite sweeps, verified against the checkout (S1-06, S1-07, S4-01).** Five `Actor.cpp`
  ranges were re-derived and each endpoint checked by name: `GetDexterityAC` `2365–2391`,
  `GetWisdomAC` `2394–2406`, `GetSkill` `10397–10419`, `RefreshPCStats` `3031–3156`,
  `GetArmorCode` `11751–11763`; the duplicate `getArmorCode` doc comment (whose second range
  started inside `HasPlayerClass`) is gone. `PCStatStruct.js`'s whole constant block was 4–7
  lines early: `SetQuickItemSlot` `33–39`, `InitQuickSlot` `41–128`, `GetSlotAndIndex`
  `131–168`, `GetHeaderForSlot` `172–182`, `RegisterFavourite` `225–236`, `GetStateString`
  `238–248`, `EnableState` `250–262`, `DisableState` `264–272`, `RegisterFavorite` `192–223`.
  `Spellbook.js`'s header block now cites `Spellbook.h:27,30,32–37,39–46,48–54,56,58–70,72`
  (and the structs `74–78`, `80–83`), with the IWD2 count moved under its enum, as upstream.
- **The font atlas note was wrong; the blit now adds `glyph.pos` (S5-05).** Upstream's
  `BlitGlyphToCanvas` starts from `p + glyph.pos` (`Font.cpp:30`), and `AddGlyph` passes
  `p.y = (pos.y < 0) ? -pos.y : 0` (`:99`) while mapping
  `Region(pageXPos, (pos.y < 0) ? 0 : pos.y, …)` (`:100`) — so the mapped row and the blitted
  row agree for both signs. The r1745 claim that upstream's two rows disagree is disproved; the
  port gained the `+ glyph.pos` origin and maps `pos.y` like upstream. The one remaining
  difference is documented in place: the negative-origin clip advances by `glyph.pitch` rows
  where upstream advances `-blitPoint.y * size.w` bytes (`:33`, `:40`), identical while
  `pitch == size.w` (true for every glyph source the engine builds) and unreachable from
  `AddGlyph` because `p` compensates `pos`. Pins: `r1755-wave14-b6b.test.js`.
- **`StringSizeWidth`'s advance is an `ieWord` (S5-12).** `chrW -= GetKerningOffset(...)`
  (`Font.cpp:551–555`) is a 16-bit unsigned subtraction, so a glyph narrower than its left
  kerning wraps to ~65532 instead of going negative — `stringSize` already kept the `& 0xffff`
  (`Font.js:377`); the single-line width now does too. Pin: a 1 px glyph with 5 px kerning
  advances 65532.
- **`BAMImporter.getPalette` uses the C++ default format arguments (S5-06).**
  `PixelFormat::Paletted8Bit(palette)` (`BAMImporter.cpp:286`) is `(false, 0)`, not the frame
  path's `(true, CompressedColorIndex)` (`:170`). Pin: `bam.test.js` asserts
  `format.HasColorKey === false` and `ColorKey === 0`.
- **`EdgeScrollOffset` comes from the config, and the click lookup stops inventing an argument
  (S5-08, S5-09).** `GameControl.cpp:1683` reads `core->config.EdgeScrollOffset`
  (`InterfaceConfig.h:81` default 5); `boot.js` now supplies it, and a hand-built control falls
  back to the `CoreSettings` default instead of 0 — with 0, `mask.expandAllSides(-0)` left the
  mask equal to the frame and `OnGlobalMouseMove` could never set a scroll vector.
  `PerformSelectedAction` passes `GetActor(p, flags)` only (`GameControl.cpp:2355`,
  `Map.cpp:1922`); the third argument that kept the hover self-filter (`:1334–1336`) on the
  click path is removed — it was an invented behaviour (rule 11), and upstream deliberately lets
  a click land on the main selected actor. Pins: `r1755-wave14-b6b.test.js` (the ctor fallback,
  a real border scroll, and the two-argument call).
- **`StringSizeWidth`/`BlitGlyph` pins bite on the old code** — both were mutation-checked
  (`p`-only origin, `segment.y = top`, no `& 0xffff`, two-argument `getActorAt` removed).
- **GUISTORE's InfoWindow deletes control 9 (S6-05).** `GUISTORE.py:1577–1579` removes the
  empty button for BG2/EE and IWD2 (`Window.DeleteControl(9)`); the port only hid it, leaving a
  control that still takes focus/hotkey/mouse dispatch. `infoWindow` is now exported
  (`openStoreInfoWindow`) because a Python module function is part of that module's surface; the
  pin drives the real window and asserts both branches.
- **`housekeeping` walks the live set (S2-12).** `Playback.cpp:211–220` erases from
  `activeSources` while walking it; the port copied the set (`[...activeSources]`) on every play
  cycle. A `Set` iterator tolerates deleting the current element, so the copy is gone. Pin: a
  source added mid-sweep is visited (a snapshot would miss it).
- **The `hasinnateability` pin now supplies a differing object (S6-06).** `GameScript.cpp:187`
  binds the name to `HaveSpell`, which reads the Sender; `Triggers.cpp:1260`'s object-resolving
  `HasInnateAbility` is never registered. The pin asserts both directions with a trigger object
  pointing at another actor, so a regression to the object-resolving body fails.
- **Two records (S4-08, S6-04).** `EffectQueueFactory.js` is a deliberate port addition: a leaf
  module both `Spell.js` and `EffectQueue.js` can import, because the direct edge closes a
  module cycle that made `Selectable extends Scriptable` evaluate before `Scriptable`
  (r1686 W10-FXA-10). And `GUIJRNL`'s note edit/delete implement two TODOs that upstream's own
  Python leaves open (`GUIJRNL.py:124–142` passes no strref; `:220–222` says the edit flow is
  "too annoying to implement"), backed by the port-only `updateJournalNote`
  (`GUIScript.js:2024`) which writes through the engine's journal API — recorded here as a
  documented extension of the GUI script layer, not an engine mechanism.

## 2026-12-06 · r1756 — wave-14 batch B8 (part 1): the PST armour pool, feat gates, overlay blend

- **The PST `spwi102` armour pool is ported (S1-08).** `ModifyDamage` now runs upstream's
  pseudo-soak between the guardian-mantle block and the weapon-enchantment read
  (`Actor.cpp:7742–7751`): with `pstflags` and a live `ACVsDamageTypeModifier` whose source is
  `spwi102`, `DecreaseParam3OfEffect(ref, damage, -1)` consumes the pool; a non-zero remainder
  means the pool is exhausted, so every effect of the spell is removed and `ModifyDamage`
  returns with the damage **unchanged** — upstream throws the remainder away
  (`decreaseParam3OfEffect`'s result is used as a boolean only), a quirk the pin keeps. The
  resref removal is `EffectQueue.removeAllEffectsOfSpell` (`EffectQueue.cpp:1421–1471`); its
  second half — re-applying the inverse of each instant/permanent `EFFECT_SPECIAL_UNDO` feature
  so a clab's permanent stat mods are undone (`:1432–1469`) — is **not** ported yet and is
  documented in place: no live port path calls that overload, while the PST pool needs exactly
  the first half. The scope note that claimed the IWD2 ironskin branch was unmodelled (it has
  been ported since r1045, `:7789–7796`) is corrected.
- **`DecreaseParam3OfEffect`'s `Parameter2` match is an ieDword compare.** The PST block passes
  `-1`, which is `0xffffffff` in the stored field; a strict JS `!==` never matched it, so the
  pool silently never consumed. It now compares `>>> 0`, like the C++.
- **Boolean feat gates use `HasFeat` (S1-09).** Six sites (`SubvocalCasting`,
  `CombatCasting`, `BlindFight`, `WeaponFinesse`, `PreciseShot`, `StrongBack`) called
  `getFeat()`, whose `GetFeat` law answers the _mapped stat_ — 0 for a feat mapped to a stat
  that happens to be 0, and `-1` (truthy) for an out-of-range index. `HasFeat` is the bitfield
  (`Actor.cpp:10442–10452`), so the gates now ask for the bit. `ArmoredArcana` and
  `ArmourProficiency` keep `GetFeat` because upstream compares its numeric answer
  (`:2354`, `:11389`). Pin: `r1756-wave14-b8.test.js` maps `StrongBack` onto a 0-valued stat
  and asserts the encumbrance bonus still applies.
- **The overlay blend is feature-gated, and the decision is a pure projection (S5-11).**
  `TileOverlay::DrawOverlay` draws the water with `HALFTRANS` only under
  `LAYERED_WATER_TILES` and then blends the tile's _secondary_ animation over it; without the
  feature the water is opaque and the _base_ animation is the mask (`TileOverlay.cpp:74–92`).
  `AreaView` hard-coded 0.5 and always used the secondary index. The branch now lives in
  `overlayCellBlend(layeredWater, cell, indices)` — a pure function the bake calls — so both
  arms are pinnable without a baked surface (`r1756-wave14-b8.test.js`).
- **The `AreaView` host bake is the recorded interim seam (S5-13).** `core/Video/AreaView.js`
  bakes floor + overlay layers into one `RgbaSurface` for the web host instead of driving
  `Map::DrawMap`/`TileOverlay`'s per-frame blits, and 27 test files consume it. It is the
  documented form of the rule-13 problem: the target is the ported `Map.drawMap` →
  `TileOverlay::Draw` path drawing through the video seam, with `AreaView`'s straight-line bake
  deleted in the same commit that switches the host over. Until then it stays an engine-owned
  projector (no host code inside), it keeps citing the oracle at every law it re-implements
  (overlay gating above, tile-order rules in `renderOrder`), and it must not grow new
  behaviour that `Map`/`TileOverlay` does not have. Its removal is tracked by S5-13's
  follow-up, not by a new row: switching the host to the ported raster is the milestone.

### r1756 addendum — the movie loop's `SwapBuffers(0)` (S2-10)

`MoviePlayer::Play`'s loop condition is `SwapBuffers(0) == GEM_OK` (`MoviePlayer.cpp:91`), and `0` is
the "refresh cap" argument (`Video.cpp:121–140` → `GetVirtualRefreshCap`) — not the seam's default
30, which is what `this.services.swapBuffers?.()` silently passed, capping every movie at 30 fps.
It also trusted an absent seam: `undefined !== false` counted as success, so a codec that never
ends spun forever (rule 21). The loop now goes through `swapMovieBuffer()`: it calls the video
seam's `swapBuffers(0)` and, when the seam has no `swapBuffers`, logs once and returns false. The
seam lives on `services.video` like the buffers the same loop pushes (`drawingBuffer`,
`subtitleBuffer`); the movie tests that stubbed a top-level `services.swapBuffers` moved with it.

## 2026-12-06 · r1757 — wave-14 batch B8 (part 3): the last four rows

- **`Main`'s own `time` is the tick stamp (S2-05).** `mainLoopFrame` writes its `:1052` sample
  into the driver's `frameClock.lastGameUpdate` when the gate fires (`Interface.cpp:1060`), and
  boot's two loops (`updatePregameLoop`/`updateGameLoop`) no longer re-read the clock after the
  frame. A driver that re-sampled measured the next gate from a later instant, so a tick could
  slide a frame whenever the second read crossed a boundary. Pins: the stamp is that frame's
  value under a per-frame-constant clock, no read happens after the loop, and a frozen frame
  leaves the stamp alone.
- **The custom font directory is a search source (S2-06).** `initializeSearchPath` mounts
  `config.CustomFontPath` as `"CustomFonts"`, last and lowest priority, with a plain
  `DirectoryImporter` (`Interface.cpp:424–425`, "Purposely add the font directory last since we
  will only ever need it at engine load time"). A TTF the game names but only the system ships
  now resolves.
- **The 8-bit channel split is a recorded deviation (S2-09).** Upstream's
  `ReadSamplesIntoChannels` copies RAW bytes (`WAVReader.cpp:81–110`) and then asks OpenAL for
  16-bit samples anyway (`OpenALAudio.cpp:617–625`) — an 8-bit WAV is reinterpreted, which is
  its own defect. The port decodes through `ReadSamples` (`:57–76`), keeps upstream's chunk
  geometry and doubled accounting, and now says DEVIATION at the site. Pins cover both depths
  (8-bit decoded values, 16-bit byte-identical).
- **S4-07 is disproven, not fixed.** "65 of 498 registered names never named in a test" is a
  coverage metric, not a behaviour that can break. The laws behind it are already pinned:
  `r1754-wave14-b6.test.js` counts each plugin's registrations and requires a callable handler
  per row, and `r1514-iwdopcodes-registration.test.js` binds real names through
  `OpcodeRegistry.init` over an effects.ids table. Writing 498 per-name tests would add no law;
  the row moves to the archive marked `disproven` with that reasoning (rule 18 keeps the record).
- **Wave-14 is drained: 61 of 61 rows.** 59 fixed, 2 disproven (`S3-10`, `S4-07`). Every batch
  landed with its own pinned tests, a dated entry here, and the row moved to
  `found-issues-archive.md` with fix, test and commit.

## 2026-12-06 · r1758 — wave-14 closure pass: a pin for every remaining row

Draining the ledger left nine wave-14 rows whose "fix" was a cite, a module header or a
recorded decision — i.e. nothing behavioural — and those had no unit test behind them. The
goal's contract is that _every_ fix is pinned, so this round pins them and repairs two
table rows whose cells carried an unescaped `|`.

- **A cite is a claim about upstream, so it is pinned in both directions.**
  `r1758-wave14-cite-pins.test.js` re-derives the ranges wave-14 repaired — `S1-06`'s five
  `Actor.cpp` limbs (2365 `GetDexterityAC`, 2394 `GetWisdomAC`, 3031 `RefreshPCStats`, 10397
  `GetSkill`, 11751 `GetArmorCode`), `S1-07`'s nine `PCStatStruct.cpp` limbs, `S4-01`'s eleven
  `Spellbook.h` constants and `S5-10`'s `WindowManager.cpp:499–529` `DrawCursor` — and asserts
  the oracle line at each anchor still _starts the named limb_, then that the port still carries
  that exact range. Same shape as `r1719-actor-cites.test.js`; the oracle half skips without the
  local checkout (it is never shipped). Verified negatively: shifting one anchor by a line turns
  the test red.
- **A redirect stub must stay a stub (S6-08).** The three placeholder modules are imported and
  asserted to expose an empty namespace, plus a header that names the module carrying the
  behaviour — a stray export would silently fork `ScriptLinks`/`ActionLinks`/`StatTriggerLinks`.
- **A recorded deviation is pinned where it acts (S3-05).** Upstream builds a `Gem_Polygon` for
  any non-zero vertex count (`AREImporter.cpp:766–777,887–910`) and `Polygon.cpp:14–25` aborts on
  fewer than three vertices or an empty bbox, so malformed authored data kills the load. The
  port keeps the container/door and drops only the outline; the test drives `importArea` over the
  demo area with a 2-vertex/zero-bbox outline and with a well-formed one, and asserts both arms.
- **Three rows' pin is the record itself.** `S4-08` (`EffectQueueFactory`), `S6-04` (journal note
  edit/delete) and `S5-13` (`Video/AreaView.js` interim bake) changed no behaviour — their law is
  the decision recorded here and in r1755/r1756, and their code is exercised by the suites that
  import the affected modules. Their archive rows now say so instead of implying a test.

## 2026-12-06 · r1759b — the GemRB.log refusal that was never a success

The live web console showed `error [other:SaveStorage] appendFile refused: GemRB.log` at every
log flush. The line is true, and it should not have happened: it is the tail of a lie one layer
below it. (The wave-15 review of the same tree recorded the `appendFileSync` half independently as
row **W15-04**; this round fixes the whole chain, so that row's closure pass should move it here.)

- **The VFS write wrappers dropped the adapter's answer.** `GameFilesystem.writeFileSync` /
  `appendFileSync` answer a refused write with `false` (both shipped adapters do;
  `PosixFile.openNew` already tested it), but `VFS.js`'s two wrappers called the adapter and then
  returned `true` unconditionally. So `openLogFileSink`'s `fopen("wb")` looked successful on the
  web host, whose save overlay only writes inside a save draft; `addGemRBLog` therefore never took
  its upstream fallback, kept a sink for a file that never opened, and every `flush` appended
  nowhere. The wrapper then reported the refused append as written, so the pending text was
  dropped and only the adapter's own `appendFile refused` line remained — one per message.
  Probe on the pre-fix code: `writeFileSync → true`, `appendFileSync → true`, and
  `openLogFileSink("GemRB.log")` returned a sink over an adapter that answered `false` to both.
- **The fix is the platform's error law, not a host branch:** both wrappers relay the adapter's
  boolean (`!== false`, so a host that returns nothing still counts as success). Upstream's path
  is restored: `<GamePath>/GemRB.log`, then `<CachePath>/GemRB.log`, then
  `Log(WARNING, "Logger", "Could not create a log file, skipping!")` (`Logging.cpp:98–118`), and no
  writer is attached when neither opens.
- **The retry buffer is bounded (rule 21).** A refused append keeps its chunk for the next flush
  (wave-14 S2-01), which on a host that refuses forever grew a whole session in memory. Past
  1 MiB (~128 maximum-size lines, `formatMessage`'s 8192-byte cap) the oldest chunks are dropped
  and the first such loss is named once per sink as a WARNING (byte count, cap) through the host
  logger — never through `Log()`, which would re-enter the sink being flushed; a sustained refusal
  must not log a drop line per message. 1 MiB is the port's stand-in for stdio's fixed `BUFSIZ`.
- **The save overlay no longer cries error for a read-only installation.** `#rejectWrite` logs a
  **warning** when the refused path is outside the save tree (the boot-time `GemRB.log`, config,
  character exports: a read-only mount doing its job) and stays an **error** inside it (a save
  write outside its draft is a broken save pipeline). The console at web boot now reads three
  warnings — two refusals plus upstream's `Could not create a log file, skipping!` — and nothing
  repeats per flush.
- Pins: `packages/engine/test/r1759b-vfs-write-refusal.test.js` (relayed refusal for both
  wrappers, no sink and no append over a read-only host, `addGemRBLog`'s two-step fallback and
  warning, and the bounded retry: two 200×8 KiB floods stay at exactly the cap, the oldest go and
  the newest line survives) and the save-overlay level split in
  `packages/platform-web/test/save-filesystem.test.js`.

## 2026-12-06 · r1760 — wave-15 batch B1: three laws that were dead on a string

Wave 15's first batch is the cheapest kind of truthfulness: three one-line defects that made a
ported rule unreachable, found by re-reading `EffectQueue.js` against the C++ one day after the
wave-14 ledger was drained.

- **`HasFeat`/`GetFeat` take a `Feat`, never a name.** Two arms passed a string:
  `actor.hasFeat("ImprovedEvasion")` (`EffectQueue.js:1516` vs `EffectQueue.cpp:1071`) and
  `caster.getFeat("SpellPenetration")` (`:1397` vs `:973`). Both functions index the
  `IE_FEATS1` bitfield by an integer (`Actor.js:6614`/`:7387`, a faithful copy of
  `Actor.cpp:10423–10452`), so a string yields `idx >= Feat.count` false, `idx >> 5` NaN and a
  `BaseStats[NaN]` read — the improved-evasion half-damage and the (greater) spell-penetration
  +2/+4 never happened on IWD2 or in the 3ed resistance check. Fixed to `Feat.ImprovedEvasion`
  (31) and `Feat.SpellPenetration` (64); `iwd2fx` stays the gate in both arms.
- **`BonusForParam2` sums a signed total.** `sum += fx.Parameter1` added the unsigned `ieDword`,
  so a −10 modifier contributed +4294967286 where upstream's `int sum += ieDword`
  (`EffectQueue.cpp:1942–1952`) wraps to −10. The port now wraps explicitly
  (`sum = (sum + fx.Parameter1) | 0`), the same sign-extension the sibling `maxParam1` already
  did (`:1549`).
- **Pinned where they act:** `r1759-wave15-b1.test.js` (4 tests) asserts each law _and_ its
  control (no feat → only `FailForHalf`; no penetration → resisted; the IWD2-only gate). Replayed
  against the pre-fix tree: 3 of the 4 fail there, so these are regression pins, not record pins.

## 2026-12-06 · r1761 — wave-15 batch B2 (part 1): two paths that quietly turned a failure into nothing

- **A rejected speech read is a failure, not an absence (W15-05).** `resolveSpeech` did
  `scheduler.getBytes(...).catch(() => null)` and then `if (!bytes) return;`, so an I/O error, a
  malformed cache entry or a throwing host adapter produced the same silence as a monster with no
  voice — and no line anywhere. The read now goes through `readSpeechBytes` (exported from
  `boot.js` so the law is pinnable headlessly), which logs `speech sound <REF>: <reason>` at
  WARNING through the host logger and returns null; a genuinely absent sound stays silent, which
  is what upstream does (`ResourceManager.cpp:176–182` logs a _failed_ read only).
- **The cache budget is a property of the directory (W15-06).** `FileCache`'s 1 GiB counter was a
  module `let` while the entries lived in a plain `Map`: `cacheDirectory.clear()` — what
  `bootEngine` does on **every** boot (`Interface.cpp:305–312`, `boot.js:2111`) and ~14 test sites
  do — emptied the map but left the total, so after one reboot the stale count exceeded the budget
  and `CacheFileStream.close()` evicted every other entry, making `openCacheFile` answer null for
  files that were still reachable. The map is now a `CacheDirectory extends Map` whose `clear()`
  zeroes the counter, so every caller is fixed at once; `cacheByteCount()` exposes the total for
  diagnostics and the pin.
- **Pins:** `r1761-wave15-b2.test.js` (4 tests: rejection logged once and named, absence silent,
  clear resets the total, replacement keeps it honest). Mutation-checked: deleting the
  `cacheBytes = 0` line turns two red.

## 2026-12-06 · r1762 — the glyph atlas goes back through the driver, so late glyphs reach the texture

Live report (web host, BG2:EE, Chateau Irenicus): message-pane and overhead text render with
**runs of letters missing**, the advance still there — "Imoen" as "moen", "FIGHTER" as "F G",
"Inventory" as "In entory".

- **What it was.** Two halves of `GlyphAtlasPage` were ported as engine-only plumbing.
  `ensureSheets` built the page sheet as a bare core `Sprite2D`, and `AddGlyph` wrote the page
  buffer without telling anyone. The SDL driver _adopts_ a bare sprite — one texture copy on
  first use (`SDLTextureSprite2D.forSprite`) — and a copy cannot see later writes. Upstream does
  neither: the sheet is `VideoDriver->CreateSprite(SheetRegion, pageData, fmt)`
  (`Font.cpp:126–149`) and `AddGlyph` brackets its copy with `Sheet->LockSprite()` /
  `Sheet->UnlockSprite()` (`:88–91`, `:110–112`), which in the SDL driver is the re-upload
  trigger (SDLSurfaceSprite2D.cpp:85–94, :310–326).
- **Why it only shows on the web.** `AddGlyph` after a draw only happens for a _lazily_ built
  font: `TTFFont::GetGlyph` rasterizes on demand (`TTFFont.cpp:139–151`) while BAM fonts pack
  every glyph before the first draw. BG2:EE's `fonts.2da` marks its UI fonts `FLAGS=0`, i.e.
  TTF-preferred, and the web driver is the only host with a face rasterizer
  (`video.loadFontFace`), so the browser loads NORMAL/FLOATTXT/REALMS/STONEBIG/TOOLTIP as TTF
  while every headless harness falls back to BAM fonts. The browser loader was right; the
  atlas upload path was missing.
- **The fix, at the upstream seam.** `Font`'s atlas pages now create their sheets with
  `video.createSprite(...)` (the same host seam `Video::CreateSprite` already is; a driver that
  draws straight from pixels still returns its own plain sprite, and a refusal is logged and
  falls back to a plain sprite — rule 12). `AddGlyph` locks before writing and unlocks after,
  for both the normal and the inverted page, exactly where upstream does. Nothing else in the
  draw layer changed.
- **Evidence.** Web host, same boot, same panel: `FIGHTER → "F G"`, `QUICK WEAPONS → "Qui   E  ON"`,
  `GROUND → "R"` before; all complete after — captured by driving headless Chromium against the
  dev server (`?game=/game&hero=random&area=AR0601&debug=1`) and calling the ported `GUIINV`
  page, then re-running the same capture with `Font.js` stashed (screenshots under `grb-tmp/`,
  not committed). Message pane: `about.` was `"a o t."` and is now whole.
- **Pins:** `packages/engine/test/font-atlas-upload.test.js` (6 tests) — the sheet comes from
  `createSprite` over the live page buffer, a late glyph locks/unlocks it, no lock before a
  sheet exists, the inverted sheet is invalidated too, growth rebuilds the sheet over the grown
  buffer, and a refusing driver is logged instead of drawn into. Five of the six fail on the
  pre-fix code.
- **Docs:** the atlas law and its two invisible halves are written up in
  [`specs/gui-fonts.md`](specs/gui-fonts.md) § "The glyph atlas and its upload law" (which also
  drops the stale r1016 "no glyph atlas" note).

## 2026-12-06 · r1763 — wave-15 closes: the last 31 review rows (B2–B7)

Report: [`audit-code-review-wave15-2026-12-06.md`](audit-code-review-wave15-2026-12-06.md). Every
row was re-read against the cited oracle line before it was changed; outcomes and pins are in
[`found-issues-archive.md`](found-issues-archive.md) under r1763.

- **Silent paths now speak (W15-07…10).** Python aliases resolve through `callAlias`, which logs
  an unresolved seam the way upstream reports an uncallable entry point (`GUIScript.cpp:13419–13423`);
  the node `isDirectorySync` logs a non-`ENOENT` stat; a missing fog input is logged; and the
  game's weather/tint methods are called directly, as `Map.cpp:1153`/`:1004`/`:1064` do — a stub
  that lacks one now throws in its test instead of drawing nothing.
- **The host stands down (W15-11…14, rules 13/14).** The plain-`l` log shortcut runs only without
  the CHU HUD (BG2:EE binds `Quick Load=L`). The F1–F12 host branch is deleted rather than
  declared: the engine already binds `GEM_FUNCTIONX` hotkeys on the action buttons
  (`GUIScript.cpp:10563`). `EdgeScrollOffset` is read live off the config like
  `GameControl.cpp:1683`, so the host's interim switch-off writes the config. The host's
  `Date.now()` colour-cycle write is gone; the engine tick is the one writer.
- **Parity limbs (W15-15/16/18–24).** `EntrancesOffset` is `Count ? headersize : 0`; the animated
  water contract shares `overlayCellBlend`; the duplicate first-half `removeAllEffectsOfSpell` is
  deleted and the PST pool calls the complete `RemoveAllEffects(ResRef)`; the movie loop stops on
  anything but `GEM_OK`; `CustomFonts` is a plain-directory source; every sound seam walks the
  SoundMgr types acm → wav → ogg (`readSoundBytesSync`); `BlitGlyphToCanvas` keeps upstream's
  pixel-count top clip (both limbs, the quirk included — it is unreachable from AddGlyph);
  `TakeItemListPartyNum` grants through a blank action; `Trigger::Evaluate` traces under
  `DebugMode::TRIGGERS`.
- **PST automap notes are a known gap, not a misread (W15-17).** The 532-byte AUTOMAP_INI record
  needs the map's SmallMap frame and the autonote.ini merge, which belong to the PST:EE milestone.
  Reader and writer refuse those records with a WARNING (recorded in `known-issues.md`).
- **One import that cannot be made (W15-31).** Importing the six Door.h flags from `Door.js` into
  `AREFormat.js` closes the cycle Scriptable → AREFormat → Door → Highlightable → Scriptable and
  throws a TDZ error when Scriptable, AREFormat or Door is the first module loaded (only `boot.js`
  and `index.js` survive). The constants stay restated, with the reason in the comment and a
  parity pin, and the stale `sim/doors.js` / `:827` note now cites `Door.js` and `:845`.
- **The ledger stops describing impossible work (W15-33).** 89 `entries` named `packages/sim`
  or the deleted `packages/core`. Paths were re-pointed (`_archive_/sim/…`, the three core decoders
  to their engine importers), the 78 sim-only rows became status `archived` (the done bucket in
  `manifest-io.mjs`), and `port-status.mjs` no longer skips archived rows when it checks paths.
  The gate `scripts/port-ledger-targets.test.js` fails on any missing path or legacy package. It
  also caught one row whose test (`r1488-audio-clock`) r1698 had deleted; that row now points at
  a new `PlaybackHandle::IsPlaying` pin.
- **Records (W15-25…30/32/34) and pins (W15-35…37)**: corrected cites, the orphaned class comment,
  the honest `setIniResdata` doc, the `outlineOrServices` name, a log-capturing b3 case, the
  restored `derived=true` case, and the facade-scoped alias scan.
- **Pins:** `r1763-wave15-rest.test.js` (12), `apps/game/host-input-law.test.js` (4),
  `map-stencil.test.js` (+2), `platform-node/test/filesystem-write.test.js` (+1),
  `scripts/port-ledger-targets.test.js` (2), plus the amended wave-14 pins.

## 2026-12-06 · r1766 — parity wave 16 closed (45 rows)

Source: [`audit-parity-wave16-2026-12-06.md`](audit-parity-wave16-2026-12-06.md) §10, batches B1–B4.
Rows and their statuses are in `found-issues-archive.md` (r1766 section).

- **Live laws (B1).** The cache directory owns its byte count (`set`/`delete`/`clear`), so the
  `LoadGame`/`SwapoutArea` deletes no longer make the budget over-evict (`FileCache.cpp:20–43`).
  The second speech limb (`resolveSpeech`) is deleted; the voice plays once, inside
  `DisplayStringCore` (`Actions.cpp:1780`). The actor's `svc()` reads the five `CFGCache` options
  as live getters (`Actor.cpp:1572–1585`). Existence sounds get the audio listener and Core's
  `WithinAudibleRange` (`Actor.cpp:3901,3904`). The item ext header keeps its three
  `MeleeAnimation` words (`ITMImporter.cpp:314–316`), so armed actors stop always jabbing.
- **Interface-ctor wiring.** Boot now calls `setVFSConfig` (`Interface.cpp:281`), builds the
  `PathFinderScheduler` from the two pathfinder options (`:673,678`), and offers
  `registerInterfaceHotKeys`, which binds Ctrl+Space to the console (`:665–671`).
- **IWD2 and the Python facade (B2).** `GetActor`'s `RULES_3ED` block is ported
  (`AREImporter.cpp:1138–1161`). The facade gains `getGame`, `feats` (resolves `Feats.<name>`,
  `GUIScript.cpp:10216–10224`) and `resetActionBar` (`:10723`).
- **Records with behaviour (B3).** Song-list default 0 (`Map.h:470`). An odd TIS
  `TilesSectionLen` is warned about, not refused. `SetupHP` reads `hpconbon` row `CON-1` and
  takes `opts.isBG1` (`LUCommon.py:378,435–436`). `Resurrect` logs an over-long death variable.
  Each action name has one home. The nine `nullptr` script names are bound to `null`, so they
  warn once as upstream does. `DataStream.writePoint` and `Tooltip.TextSize` exist. The TTF
  non-scalable branch calls `setPixelSizes(height, width)` on the chosen strike.
- **Deviations recorded here (no code change):**
  - _StupidityDetector (S1-04)._ It vets a cache **directory** before deleting its files
    (`Interface.cpp:3084–3114`). Our cache is an in-memory map with no directory, so there is
    nothing to vet. It stays ported and tested for a future disk-backed cache.
  - _`gemrb_path.txt` (S1-07)._ Upstream writes it so WeiDU can find the game
    (`Interface.cpp:655–662`). The port mounts game folders read-only and WeiDU never runs
    against a browser mount, so the file is not written.
  - _ACM decoder naming (S1-12)._ `ACMReader.js` re-implements `decoder.cpp` and `unpacker.cpp`
    (23 functions) under its own names, with no entry until now. It decodes the same bit-stream.
    Re-porting it under upstream's names is a naming task and waits for
    the audio milestone (sounds are skipped by the boot plan).
  - _ZLib seek-back (S1-13)._ The web inflater has no `inflateSyncInfo`, so the
    `Seek(-avail_in)` tail is computed from the bytes `inflate` reports consumed. Every current
    caller passes exact block lengths, so the branch is latent.
  - _IWD2/PST unhardcoded tables (S4-02)._ Only bg2/bg2ee/shared are vendored. The IWD2 and PST
    sets land with their milestones, after BG2:EE (AGENTS.md "Default target and sequencing").
  - _`ACTION_DEFERRED` (S6-06)._ GemRB reads resources synchronously. On the web host a
    one-shot action can need a resource the async read path has not prepared yet. The action
    returns `ACTION_DEFERRED` and stays at the head of its queue until the resource is ready
    (`GameScript.js:648`; upstream's loop is `Actions.cpp:646–696`). This is the thinnest seam
    rule 11 allows; the bytes still come through `ResourceManager`'s read path.
- **Closed without a change.** S2-02 is unreachable: the GAM writer supports only BG2/TOB and
  PST, where the section cursor is upstream's value. S2-06 is a mislabel: `Readiness:` is a
  reviewed estimate (README.md:33); `port-methods.mjs` now calls its column `ledger=`. S4-08 is
  disproven: the auditor skipped the 8-byte replacement resref at 0x10, so the ITM offsets are right.
- **Tooling (B4).** `mem-guard.mjs` bounds each `ps` snapshot at 5 s. `check-oracle-cites.mjs`
  adds a report-only named-cite check: `Name (File:a–b)` whose window never mentions the name
  (`--list-names` lists them, `--strict-names` fails on them).
- **Pins:** `r1766-wave16-b1.test.js` (5), `r1766-wave16-b2b3.test.js` (11), `ttf-font.test.js`
  (amended), `stat-trigger-links-verify.test.js` (the reserved names are now `null`).

## 2026-12-06 · r1767 — the depth census: measuring the port instead of remembering it

Plan: [remaining-parts-plan.md](remaining-parts-plan.md) §3.1 and §15 round A. The ledger's
`portPercent` is a hand judgement, and §1.2 showed it had drifted (methods its notes call "not
ported yet" resolve in the tree). Before any later phase can be sized, the number has to be
measured. This round lands the measuring instrument and its first run; it changes no engine code.

- **`scripts/port-depth.mjs`** — a function-body depth census. Upstream side: every function
  definition in a `.cpp` with its line span, body LOC (comments and blank lines excluded), branch
  points (`if`, `case`, `?:`, `&&`, `||`) and game-type checks (`HasFeature(GFFlags::…)`,
  `GameType`, `IsIWD2`, `pstflags`). Port side: the same names through the shared resolver,
  counting the same metrics plus the `File.cpp:` cites that land inside the upstream span. Flags:
  `SHALLOW`, `FEATURE-DROP`, `UNCITED`, `STUB`, each at the threshold §3.1 states. `--out` writes
  the per-file tables and `summary.json` (round A: Actor/Inventory/FXOpcodes →
  `grb-tmp/port-depth/`); `--all` covers every must-port `.cpp` partial in ~4 s.
- **The resolver has one home now.** `toCamel`/`ALIASES`/`FOLDED`/`resolveElsewhere`/
  `classNameFor`/`hasConstructor` moved from `port-methods.mjs` into `scripts/port-resolve.mjs`, so
  the name census and the depth census cannot disagree about what "ported" means. `port-methods`
  output is byte-identical after the move (1,305/1,305 present, 0 missing).
- **Four resolution layers the first run needed** (each is "the port says where it lives", never a
  guess): a C++ constructor resolves to JS `constructor`; a name that only appears as a quoted
  string is a data-table entry (`Actor.cpp`'s `pcf_*` name table); a module-scope
  `const fx_x = factory(…)` resolves to the _factory's_ body (IWDOpcodes' eye spells), since the
  call line is not the behavior; and when several JS definitions share a name, the one whose own
  cite lands inside this upstream span wins — that is how `Inventory::RemoveItem(resref, …)`
  finds `removeItemByRef` instead of its overload's `removeItem`, and it is why `RemoveItem` no
  longer shows a false `FEATURE-DROP` for `NO_DROP_CAN_MOVE`.
- **Two shapes are not depth-measurable and now say so.** A C++ header is declarations, and the
  port has no separate header module, so `--all` skips `.h` files and an explicit header argument
  reports `depth n/a` (a 3 % "depth" for `Game.h` would be a number without a meaning). Opcode
  plugins resolve through the `EffectDesc` table (`Name → fx_fn → JS handler`) rather than by
  function name — `--all` now yields that matrix for FX (333/334 bound), IWD (112/113) and PST
  (22/23).
- **First measurements (grb-tmp/port-depth/, not ledger percentages yet):** Inventory 64.5 %,
  Actor 61.2 %, FXOpcodes 48.3 %, Game 51.7 %, Interface 45.5 %, Map 51.0 %, GameControl 65.1 %.
  These are _depth_, not parity: they count branches and LOC, and a flag is cleared by a read plus
  a pinning test, never by loosening the threshold (plan §14). Several early flags are already
  correct-as-designed deviations a read will clear — `InitActorTables` (522 upstream LOC vs 105:
  the tables are vendored 2DAs now), `PlayHitSound` (`STUB`: sounds are deferred by the boot plan),
  `pcf_stat_wis` (a data table). Others are real reading targets (`GetSavingThrow` FEATURE-DROP,
  `DetectAlignment`/`State:Stun` SHALLOW, `ChunkActor`'s `TODO`).
- **A snapshot correction the tool already earned:** `FXOpcodes.cpp` declares 666 `fx_*` lines, but
  333 of them are forward declarations; the file defines 333 handlers plus 14 helpers. Any count
  that greps `fx_*` in that file (including the plan's §5 snapshot) is doubled by the declaration
  block. The table has 377 `EffectDesc` rows deduped to 334 handlers.
- **Deviations.** None in engine behavior. The tool is a measuring instrument: `SHALLOW` never
  closes an item, and a threshold change is not a fix.
- **Pins:** `scripts/port-depth.test.js` (27) — masking (comments, string/char literals, C++ raw
  strings, JS template literals with nested `${}`), unterminated bodies clamping at EOF, macros
  that expand to braces, `#error don't` apostrophes, signature shapes (ctor init lists,
  qualifiers, trailing return types) and rejections (`if`/`for`/brace initializers/assignments),
  LOC and branch counting, feature extraction, every flag's threshold and ceiling, `depthPercent`
  weighting, the JS definition shapes (class/private/static/module/const arrow/factory const), the
  doc-block cite window, and both opcode tables plus `parseHandlerExpr`/`splitArgs`.
