- **r2244: `core->`/`gamedata` reads go to the Interface stores, not invented service names.**
  Game.addNPC and GSUtils' travel guard read `services.saveAsOriginal`; Actor read
  `services.getDictionary`, `getStringReference` and `gamePath`; Scriptable read
  `services.setCircleSize`; Map passed `services.getPalette` to its area animations. None were
  ever set. They now use `getConfig()`, `getDictionary()`, `getDisplayMessage()`,
  `this.setCircleSize()` and the map's `gameData.getPalette`, as upstream reads
  `core->config`, `core->GetDictionary()`, `DisplayMessage`, the actor itself and `gamedata`
  (CHU-97/98). The sound-only `getStringBlock`/`getResDataINI` seams stay open (deferred sound).

- **2026-12-09 · r2245: complete the movement collision traces (MV-1/2).**
  Keep the clamped collision lookahead beside the blocked-actor branch so the
  trace uses the probe limit that actually ran. The debug flag also gates the
  wall radius sample and the post-backoff bump checks. The new pins cover
  the requested-range boundary, action retention on near-goal abandon,
  action release at a wall and the absence of radius probes with tracing off
  (`Movable.cpp:421–527`, `PathFinder.h:33–39`).
  Bump-back now reports abandonment only when it clears the path, with a
  regression pin on both sides of the destination cutoff (`Movable.cpp:297–306`).
- **2026-12-09 · r2245: repair the classic demo verification gate (CDG-1–3).**
  The demo round trip looks up each area's cache file using the configured
  CachePath. The shop test confirms the edited quantity through Done, matching
  `GUISTORE.py:1329–1334,1361–1364`. Classic and Enhanced Edition run the shared
  two-boot save scenario in separate workers so the existing per-process RSS
  ceiling applies to each edition.

- **2026-12-09 · r2246: align escape intercepts and scripted approach traces (ESC-1/2).**
  The shared `Region.intercept` rounds float32 intermediates before integer
  conversion (`Region.cpp:179–212`). Compiling the upstream Region.cpp yields
  (24,0) from (84,48) in a 640×480 viewport. Separate float32 rounding gives a
  consistent result across hosts for the side-hit calculation that some C++
  builds fuse. `MoveNearerTo` reports the
  pending action ID on its PATHFINDER channel before releasing a stalled
  actor's action, while `MNT.NoRelease` returns the flags
  (`GSUtils.cpp:1669–1679`).

- **2026-12-09 · r2247: share the typed comparison for travel identifiers (TRV-1/2).**
  `UsedExit` previously compared the portal script name case-sensitively.
  This corrects the r1263 conclusion: `ieVariable` and `ResRef` both use
  `strnicmp` (`ie_types.h:103–104`). Compare the table's area and exit
  columns using the shared eight- and 32-character helpers. Cross-area
  pathing's `GetTravelTo` uses that same ResRef comparison and retains the
  first matching travel region (`Triggers.cpp:4276–4310`, `TileMap.cpp:325–334`).

- **2026-12-10 · r2248: select the world-map lookup overload at each travel call (WMP-1–3).**
  Route computation and encounter resolution use the non-const flexible
  lookup. The nearest-entry sweep and distance query use the const exact
  lookup (`WorldMap.cpp:228–269,361–366,483–490`). Both passes share the
  fixed-width ResRef comparison. On a flexible map, the sweep still checks
  each exact numeric candidate until a hit or the 1,000 boundary.

- **2026-12-10 · r2249: use the active world map and validate encounter routes (WMP-4–6).**
  The control uses the game's current area to select the WMP and keeps the
  world-map origin for routing (`Interface.cpp:1292–1296`, `WorldMapControl.cpp:32–51`).
  Distances store signed ints after unsigned arithmetic
  (`WorldMap.cpp:265–306`, `GUIScript.cpp:2904,2920`).
  An invalid predecessor chain reports no route in the JS port. GemRB calls
  `error()` for an ownerless link (`WorldMap.cpp:369–383`), so the r1673
  partial-path recovery is replaced with a refusal. A hop limit of n − 1
  for n areas also catches cycles, and the port reports the failed hop.

- **2026-12-10 · r2250: report unsuccessful world-map dispatch (WMP-7/8).**
  The platform's preparation continuation verifies the game and source
  map before applying movement. Map dispatch reports whether any eligible
  actor received the command (`Map.cpp:332–354`); the JS return value lets
  GUIMA skip travel time on failure, including when a prior dispatch has
  already emptied the source roster (`GUIMACommon.py:34–57`).
- **2026-12-10 · r2250: isolate the native save workers (CDG-4).**
  The campaign round trip, independent classic save checks, and each
  edition's timed-inventory round trip have separate worker lifetimes.
  The original control identity check uses a weak reference so the test
  does not keep a previous boot alive. Both memory limits stay in force.
- **2026-12-10 · r2251 · Match GemRB's fatigue arithmetic (FAT-1–3).**
  The game clock and advance duration use 32-bit unsigned arithmetic.
  The fatigue timers preserve carry from a scripted advance, and the
  four-hour calculation follows the 64-bit oracle. The port uses numbers
  for ordinary elapsed times and exact unsigned division when subtraction
  underflows (`Game.cpp:1429–1494`, `Actor.cpp:3183–3209`).
- **2026-12-10 · r2252 · Route regeneration through GemRB's Constitution lookup (REG-1–3).**
  The actor now uses the shared ability cache and its feature dispatch for
  both live healing and time skips. The callers preserve unsigned clock
  arithmetic, and the regeneration effect narrows the frequency before
  adjusting it for haste or slow (`Actor.cpp:3117–3126,3158–3171`,
  `Game.cpp:1464–1474`, `FXOpcodes.cpp:958–967,3478–3535`).
- **2026-12-10 · r2253 · Align poison and disease timing (DOT-1–3).**
  Narrow the base frequency before applying haste or slow. Poison period
  products use numbers for safe integers and exact `tick_t` arithmetic
  past that range (`FXOpcodes.cpp:1947–2023,3164–3184`). The documentation
  now reflects the EE rounds override and envenom. The rules 17 and 21
  review of r2244–2253 refreshed the arithmetic guidance in Lessons 37–38.
- **2026-12-10 · r2254 · Restore area-aware saving throws (SV-1–3).**
  The saving actor resolves trap and cleric sources through its area.
  The save pipeline applies native signed conversion and unsigned effect
  arithmetic. The PST diced check compares its NEG prefix as a resref
  (`Actor.cpp:3244–3257,3314–3364`, `EffectQueue.cpp:695–709,1000–1073`).
- **2026-12-10 · r2255 · Resolve and spend spell defenses in the target queue (DEF-1–3).**
  The queue that matches a protection also resolves its charge depletion.
  Spell Trap and reflection keep their unsigned level and overlay fields.
  Spell recharge preserves the signed level check and one exact-level
  lookup. GemRB repeats the same read-only query on a miss, so the port can
  return after one search (`EffectQueue.cpp:833–875,916–920,2297–2303`,
  `Actor.cpp:9290–9312`, `Spellbook.cpp:815–837`).
- **2026-12-10 · r2255 · Isolate the classic item boot tests (CDG-5).**
  The combined guard twice killed the tree when several classic boot
  workers overlapped. Independent item scenarios use separate workers
  with one shared arena fixture. The 13 cases and memory caps stay in force.
- **2026-12-10 · r2256 · Preserve native dispel and expiry arithmetic (REM-1–3).**
  Level matching reads unsigned limits, dispel rolls use the signed level
  delta, and the expiry horizon saturates after unsigned duration conversion
  (`EffectQueue.cpp:1623–1729`). The booted effect queue releases source spell
  lookups. The port extends that release to headerless markers so repeat
  removals keep the cache reference count stable (`EffectQueue.cpp:1432–1470`).
- **2026-12-10 · r2257 · Align delayed and self-targeted spell effects (DUR-1–3).**
  Preserve the 32-bit product before applying a duration cap, scaling by
  a percentage, or adding the clock. Periodic AreaEffect uses unsigned
  intervals and deadlines. The port releases each cache acquisition after
  cloning the spell so repeated pulses keep the reference count stable.
  Spell and item self effects share the interface immunity and reflection
  path (`Effect.cpp:181–185`, `Spell.cpp:137–161,220–287`, `Item.cpp:79–94`,
  `IWDOpcodes.cpp:2424–2476`, `Interface.cpp:3691–3719`).
- **2026-12-10 · r2258 · Restore the Interface spell dispatch paths (DSP-1–3).**
  Direct and point application now use the same resource-copy path.
  Point application uses the core's projectile services for any scriptable.
  The port releases spell lookups after cloning and logs unavailable casts.
  Simplified duration reads the game clock table, and the legacy type-3
  modifier reads the caster's active effects (`Interface.cpp:896–906,3648–3674`,
  `Spell.cpp:220–258,291–304`, `GameData.cpp:179–209`).
- **2026-12-10 · r2259 · Complete the scripted spell lookup and launch path (CST-1–3).**
  Cast start and launch release the cached record after cloning. Finish
  and spellcraft checks snapshot the metadata before release. The port
  also balances casting-sanity lookups and the taming surge exit, where
  GemRB leaves acquisitions open. Shortcuts and surge replacement
  check resource existence, and scripted non-actors use the core's
  projectile services (`Scriptable.cpp:797–878,941–948,1021–1028,1099–1214,
1219–1258,1301–1413,1442–1492`).
- **2026-12-10 · r2260 · Use native signed values for casting time (CSM-1).**
  Read the header, mental speed and the effect cap as signed 32-bit
  values. Multiply the adjusted time by the unsigned round size and
  narrow before dividing by ten. Slow now lengthens a cast from a zero
  base stat (`Spell.h:69`, `FXOpcodes.cpp:2247–2271`,
  `Scriptable.cpp:1359–1382`, `Interface.h:105`).
- **2026-12-10 · r2261 · Restore disruption arithmetic and spell-resource checks (DSR-1–2).**
  Damage-time checks copy the signed spell level and release the cached
  spell before rolling. The EE Constitution modes narrow the stat before
  halving it. Script actions, shortcuts, and wild surges share a resource
  existence check. Isolated callers supplying only a spell lookup release
  that lookup when a release service is available
  (`Actor.cpp:4144–4177`, `GSUtils.cpp:151–165,2236–2263`,
  `Scriptable.cpp:1221,1243,1477`).
- **2026-12-10 · r2262 · Balance scripted item-use resource checks (ITU-1–2).**
  Slot resolution checks whether the ITM exists without acquiring a
  cache reference. Targeted actions release the item after the visibility
  and ability checks, before range and aura can delay the action.
  The port logs a resource that exists but cannot be loaded
  (`GSUtils.cpp:195–203`, `Actions.cpp:6867–6916,6952–6965`).
- **2026-12-10 · r2263 · Preserve actor item activation ownership and device levels (AUI-1–2).**
  Return activation lookups before Use Magic Device. The port also
  returns a ChargeItem lookup when the method obtains the item itself.
  Use Magic Device converts the chosen effect level to a signed int.
  The rules 17 and 21 review of r2254–2263 added Lesson 53 on release
  ownership across action passes (`Actor.cpp:9453–9468,9503–9514,
9842–9853,9924–9971`).
- **2026-12-10 · r2264 · Return weapon classification lookups (WRC-1–2).**
  Return the ammunition item after checking its launcher and before
  resetting the quick slot. Return the off-hand item after classifying
  it for the weapon slot. Both checks retain the native item and slot
  rules (`Actor.cpp:6102–6135,6363–6394`).
- **2026-12-10 · r2265 · Restore IWD2 off-hand APR and the initiative product (APR-1–2).**
  IWD2 calls the actor's existing dual-wield check when the service
  bag supplies no override, compares the modified APR as signed, and
  returns the doubled APR as unsigned. Initiative narrows the product
  before division. Later swings divide the ordinary round size
  (`Actor.cpp:6689–6714,7455–7486`, `Interface.h:105–107`).
- **2026-12-10 · r2266 · Match signed critical modifiers and packed concealment (CRI-1–3).**
  Read the critical-hit bonus as signed for both critical calculations
  and interpret the fumble threshold as signed after adding its effect.
  Shift the attacker's packed concealment as unsigned and preserve
  the target mask and Blind Fight order (`Actor.cpp:7512–7542,7604–7610`).
- **2026-12-11 · r2267 · Match backstab damage inputs and Crippling Strike (BSD-1–2).**
  Use signed multiplier and level inputs for damage, with truncation toward
  zero for the fallback dice (`Actor.cpp:9622–9640`). IWD2's special strike
  branch accepts an empty reference after a payload clears
  (`Actor.cpp:9736–9765`, `ie_types.h:192–196`). The port skips the empty payload
  lookup and still checks Crippling Strike, matching the native lookup's
  early return (`Interface.cpp:3648–3653`, `GameData.cpp:181–184`).
- **2026-12-11 · r2268 · Match IWD2 physical damage reduction (PDR-1–3).**
  Use the selected hand's enchantment for damage soak. Read flat resistance
  as signed and narrow the effect accumulators to signed ints. These keep
  vulnerabilities and the Iron Skins and effect enchantment cutoffs on the
  damage path (`Actor.cpp:7694–7720,7753–7756,7789–7802`,
  `EffectQueue.cpp:2043–2065`).
- **2026-12-11 · r2269 · Match casting concentration and spell learning (CSC-1–3).**
  Concentration uses the signed spell level and releases its lookup before
  evaluating the roll (`Actor.cpp:11593–11608`). Learning uses the actor's
  configured difficulty tier (`Actor.cpp:1595–1607,6425–6440`). The port also
  releases the cached spell on a failed learn roll, preserving its outcome
  and allowing normal cache cleanup (`Actor.cpp:6413–6416,6438–6440,6463–6465`).
- **2026-12-11 · r2270 · Match spell and skill arithmetic (SCA-1–3).**
  Spellcraft narrows the adjusted level and rolled skill to signed ints.
  Miscast chance uses unsigned arithmetic. `GetSkill` uses row zero for
  an unmapped stat without inserting into the map, widens the stored stat
  before applying bonuses, and narrows the return value
  (`Scriptable.cpp:1188–1210`, `Actor.cpp:2339–2361,10397–10419`).
- **2026-12-11 · r2271 · Match lock, trap, and pickpocket inputs (THS-1–3).**
  Use signed skill for lockpicking, classic disarming, door and trap
  detection, and the classic theft check. The IWD2 theft check reads its
  opposing XP level as signed. The illusion check uses unsigned values
  (`Highlightable.cpp:182–193,274–293`, `FXOpcodes.cpp:4844–4903,4918–4929`,
  `Actions.cpp:4701–4726`).
- **2026-12-11 · r2272 · Match initial and sustained stealth rolls (STH-1–3).**
  Match GemRB's unsigned skill blend, light penalty, roll and chance.
  IWD2 sustained stealth uses a signed observer DC, an unsigned opposing
  total, and signed arguments for failure feedback
  (`Actor.cpp:11036–11058,11112–11166,11181–11231`).
- **2026-12-11 · r2273 · Restore hand-specific accuracy and equipped armor lookups (WTH-1–4).**
  Use the actor's dual-wield check by default and narrow the generic attack
  modifier before applying the THAC0 sign. Armor penalties and sounds use
  the configured armor slot, and sounds return the borrowed item
  (`Actor.cpp:7070–7084,7134–7158,11384–11404,11751–11762`).
  The rules 17 and 21 review of r2264–2273 added Lesson 54 for testing
  default dispatch with concrete inventory layouts.
- **2026-12-11 · IWD:EE UI and area audit (IWE-1–5, no code change).**
  The oversized IWD:EE store scrollbars match upstream. `ScrollBar::Init`
  widens the control to its widest frame (`ScrollBar.h:70–83`), and IWD:EE
  ships 64×88 `GUISCRCW`/`GUISCRC` art (BG2:EE: 16×22) that is meant for
  its scaled `.menu` UI. The root issue is the game type: `detectGameType`
  boots IWD:EE as `bg2ee`, ignoring `engine.lua` `engine_mode = 2`.
  GemRB defines no `iwdee` profile (`GUIScript.cpp:13220–13221`), so the
  profile and any art-scaling seam wait on an owner decision. Eight IWD:EE
  areas boot cleanly; the zone list is in `test-zones.md`. Added the
  `grb-dev-iwdee` launch entry. Report:
  [`audit-iwdee-ui-areas-2026-12-11.md`](archive/audits/audit-iwdee-ui-areas-2026-12-11.md).
- **2026-12-11 · r2274 · Read dword defense and touch modifiers as signed (DTM-1–3).**
  GetDefense narrows each damage-type AC modifier into its `int` sum.
  BonusAgainstCreature accumulates an `ieDword` and returns it through
  `static_cast<int>`. TouchAttack reads the critical-hit bonus as `(int)`
  (`Actor.cpp:7221–7240,11868`, `EffectQueue.cpp:1922–1929`). Without
  this, a negative stored modifier raised defense by about 2³² or turned
  a missed touch attack into an automatic critical hit.
- **2026-12-11 · r2275 · Add the IWD:EE game profile (IWE-1; owner decision).**
  GemRB defines no `iwdee` type (`GUIScript.cpp:13220–13221`), so the port
  composes one, following how upstream derived `bgee` from `bg1` + `bg2ee`:
  - Detection: `engine.lua` `engine_mode = 2` selects `iwdee`
    (`readEngineMode`; other EE installs still default to `bg2ee`).
  - `unhardcoded`: the newly vendored `iwd` set, every `bg2ee` file
    replacing an overlap (as in `unhardcoded/bgee`), then four adapted
    files from `scripts/vendor-iwdee.mjs`: bgee's `clskills.2da`; bg2ee's
    `gemrb.ini` with `WindowTitle` and `SpawnIni = 1` (IWD:EE ships 22
    area spawn INIs, BG2:EE none); and `strings.2da`/`gender.2da` with
    strrefs moved onto IWD:EE's TLK by exact text (200 of 213 exact,
    9 keep IWD's own wording, 4 absent → -1).
  - `override`: bgee's single `wildmag.2da`.
  - GUI: the bg2 scripts (`GUI_SCRIPT_GAME_DIR`), and `IsBG2EE` answers
    true for iwdee. All 33 shared CHU packs carry BG2:EE's window and
    control ids (~95% of windows identical in ids and types). `IsBG2OrEE`
    (BG2 content) stays false, and IsAnyEE follows IsBG2EE (r2056 pin
    updated). `DefaultScrollbars.iwdee` is `GUISCRCW`
    in bg2ee frame order, matching IWD:EE's own CHU controls.
  - `HasContinuation` stays 1: IWD:EE sub-areas store `-1` songs as
    BG2:EE does (IWE-3 disproven). The 4× CHU art (IWE-2) is untouched
    and needs its own scaling decision.
    `scripts/vendor-unhardcoded.mjs` now writes its index from `DIRS`; the
    old hand list had dropped PST.
- **2026-12-11 · r2276 · BG:EE boots as upstream's `bgee` profile.** The owner
  added a local BG:EE install. GemRB defines `bgee` itself, so this round only
  vendors upstream's `unhardcoded/bgee` (183 files) and `override/bgee`
  (`wildmag.2da`) and maps `engine.lua` `engine_mode = 0` to `bgee` in
  `detectGameType` (the r2275 engine-mode seam; an unknown mode still keeps
  `bg2ee`). IWD:EE's override now reuses `OVERRIDE_BGEE` instead of picking the
  file by hand. `vendor-override.mjs` writes its index from `DIRS`, as
  `vendor-unhardcoded.mjs` does since r2275. Six BG:EE areas boot clean
  ([audit](archive/audits/audit-bgee-boot-2026-12-11.md)). The SoD DLC zip is not mounted:
  GemRB has no DLC-zip mount either (BGE-1).
- **2026-12-11 · r2277 · Log the panic flight's missing action (DMA-1).** A
  gameplay audit of kill XP, death, resurrection, morale, panic and turn undead
  found them faithful ([audit](archive/audits/audit-death-morale-2026-12-11.md)); five
  depth-tool flags in `FXOpcodes`/`Actor` were false positives (seams and
  table-driven bodies). The one defect: `fx_set_panic_state`'s flight seam
  returned silently without a script compiler or when the flee action failed to
  generate, where upstream asserts (`FXOpcodes.cpp:1905`). The seam body is now
  the exported `panicFleeCore` in `boot.js`, which logs both cases (rule 12).
  The same round restores `BeginDialog`'s refusal context (DMA-2,
  `GSUtils.cpp:1122–1149`): sender name, type and flags, the sender dump and
  the target object. It exposed a debug-boot loop in BG:EE's AR2600 (Imoen's
  `Dialogue([PC])` beyond her visual range), which is upstream-identical.
- **2026-12-11 · r2278 · A short BAM frame table is upstream's zero table
  (BFT-1).** IWD:EE AR2000 threw `Palette.equals` TypeErrors on every frame.
  The goblin archer's `MGO2SDE.BAM` has five empty cycles at `FirstFrame
0xFFFF`, so `CacheFLT` sizes the frame lookup table at 65535 entries
  (`BAMImporter.cpp:233–247`). The read past the end fails whole
  (`MemoryStream.cpp:35–37`), so upstream keeps the value-initialised zero
  vector and every cycle shows `frames[0]`. The port returned `null` and fell
  back to an 83-entry identity table, so cycle 6 became 90 `null` sprites.
  `readFlt` now returns the zero table and logs a marked port warning (rule 12).
  `SetReputation` and `GetHappiness` were verified clean in the same pass
  ([audit](archive/audits/audit-reputation-bam-flt-2026-12-11.md)).
- **2026-12-11 · r2279 · IWD:EE random treasure stays IWD's (IRT-1, IRT-2).**
  A debug boot of IWD:EE AR7001 logged `Nonexistent random item … misc21 misc18`.
  The r2275 profile laid bg2ee's `randitem.2da` over iwd's, so random treasure
  read IWD:EE's BG2-style `RNDTREAS`. Every row line there starts with a space,
  so upstream's own row parse (`2DAImporter.cpp:56–73`, `String.h:121–160`) gives
  an empty row name and merges the last two cells, and the table stops at row 86. GemRB's iwd and how profiles read `RND RNDTRES`. IWD:EE ships that table
  well formed with `RNDTRE01`–`89`, the only random items its areas and
  creatures reference (209 references). The composed `iwdee.js` now keeps iwd's
  `randitem.2da`; this is a choice inside the port's own profile, since GemRB
  has none for IWD:EE. Separately, `readItemTable` now cuts keys and cells to
  8 characters, as upstream's `ResRef` (`FixedSizeString<8>`, `ie_types.h:104`)
  does ([audit](archive/audits/audit-iwdee-random-treasure-2026-12-11.md)).
- **2026-12-11 · r2280 · EE slot table for every EE profile; debug party with
  party AI (EIT-1, EIT-2; owner request).** BG:EE and IWD:EE read the game's
  EE-format `ITEMTYPE.2DA` (take/drop sounds and a `SLOT` column) as the item
  slot table, because game data precedes `unhardcoded/`. Every item type then
  admitted only the shield slot. Upstream ships the fix in
  `override/bg2ee/itemtype.2da`. `bgee` and the composed `iwdee` now mount
  that file next to `wildmag.2da`: a deliberate deviation from upstream's
  `override/bgee`, which has the same gap. The owner asked for party AI on by
  default and a realistic debug party. Host-built parties now start with
  `GS_PARTYAI` set (GemRB's `demo/SetupGame.py:18`); chargen and saves keep
  the GAM value. The debug party is five level-7 members of different races,
  classes and alignments, with spells, gear placed by the extracted
  `giveStartingItem` (`GiveEquipment`'s row body), `SCRPDESC` class AI scripts
  set at `SCR_CLASS`, and looks from `UpdateAnimationID(false)`
  ([audit](archive/audits/audit-ee-itemtype-party-ai-2026-12-11.md)).
- **2026-12-11 · r2281 · Opening a folder is the game's own start flow (STR-1,
  STR-2; owner report).** Picking a BG:EE folder dropped straight into AR2600's
  prologue with a host-built fighter — no logo movie, no START window 7 — and the
  same happened for IWD:EE, IWD2 and PST: the pre-game GUI phase was gated on
  `isBG2OrEE(eng)`, and every other family fell through to the "provisional
  fighter" path (`loadCampaignTemplate` + `STARTARE`). Two laws were missing.
  (1) `Interface::Init` arms the first GUI script itself — `QuitFlag =
QF_CHANGESCRIPT` (`Interface.cpp:568`) and `SetNextScript("Start")` (:408) — so
  `bootEngine` now does the same and a fresh boot always lands in
  `Start.OnLoad`; the host's own `setNextScript("Start")` (BG2 only) is gone.
  (2) `bg2/Start.py` serves every game type whose GUI pack is bg2, not just
  BG2: `Start.js` now uses `usesBG2GUI` (bg2, bg2ee, bgee, iwdee) and follows
  upstream's ladder (:132–165), and `RunStart2` keeps all three arms — ToB
  `INTRO`/`ThemeT.mus`, BG:EE `INTRO`/`oldthm.mus` (:24–31), classic
  `INTRO15F`/`Theme.mus`. The host's entry is now one decision in
  `apps/game/boot-entry.js`: run the pre-game loop for any folder; only the
  explicit dev entries skip it — `?debug=1`, `?save=`, `?hero=random`,
  `?chargen=0` — and each drops the armed script through the new marked seam
  `clearNextScript()` (Interface.js; upstream has no "skip the menus" path, so
  this exists only for those host dev entries, rule 13). The `GUICG.chu`
  precondition left too: a missing window is the script's own logged refusal
  (rule 12). Re-boot was verified, not rebuilt: `~Interface`'s teardown stores
  (`destroyInterface`, `Interface.cpp:676–699`) plus boot's cache/dictionary/
  GUIDict resets already make a second folder behave like a new process — BG2:EE
  → BG:EE in one page plays the logo again and shows BG:EE's own menu with empty
  `SeenIntroVideos`/`oldgame`/`PlayMode`. Harnesses that drive a game without the
  menus (`hud-entergame`, `gui-game-expansion`, `gui-spellbook-window`) drop the
  armed script like a dev entry; a pending `QF_CHANGESCRIPT` would otherwise run
  `Start.OnLoad` and clear the `EventFlag` they queue.
  [Audit](archive/audits/audit-start-entry-2026-12-11.md), `r2281-start-entry.test.js`,
  `boot-entry.test.js`.
- **2026-12-11 · r2282 · Boot order: dev entries run GemRB's demo-pack chain
  (BO-1…BO-4).** A review of r2281 ([audit](archive/audits/audit-boot-order-2026-12-11.md)) led to
  [mechanics/boot-order.md](mechanics/boot-order.md): upstream goes `main` → `Interface` (Init) →
  `Main`, the first frame always runs `Start.OnLoad`, and play is reachable only through
  `HandleFlags` (`QF_LOADGAME` → `QF_ENTERGAME`); GemRB's own quickstart is a script pair,
  `demo/Start.py` (`LoadGame(None)` + `SetNextScript("SetupGame")`) and
  `demo/SetupGame.py` (party, `GS_PARTYAI`, `EnterGame`). Slices 1–2 land here. (1)
  `bootEngine` arms `Start` only `if (!config.UseAsLibrary)` (`Interface.cpp:404–408`);
  the flag stays (`:568`). (2) Port GUIScripts `DevStart`/`DevSetup` follow the demo chain;
  the host calls `eng.armDevStart(recipe)` — upstream `SetNextScript("DevStart")` in place
  of `Start` — and every entry, dev or not, now runs the one pre-game loop and enters
  through `QF_ENTERGAME`, so `Console.OnLoad`, `Game.EnterGame` and `ConsolidateParty` run
  for dev entries too. The host's party building moved to `apps/game/dev-entry.js`
  recipes; `?save=` follows `GUILOAD.LoadGamePress` (load, load screen, `EnterGame`) with
  the load itself still awaited in the recipe (slice 3 moves it into `QF_LOADGAME`).
  Library mode is **not** for gameplay drivers — it skips `initActors`, gold pooling,
  area animations and charge sanitizing — so headless harnesses and the soak probes keep
  the marked `clearNextScript` seam; hosts no longer call it. `hasStartFlow` (the resolved
  `Start` module's `servesGame`) refuses classic iwd/how by name instead of a blank wait.
  Behaviour change: the `?hero=random` hero leaves through the real `CharGenEnd`, so it
  keeps the GAM's ControlStatus like any chargen hero (no forced party AI). BO-5 (IWD:EE
  on bg2's `Start`) stays open. `r2282-dev-start.test.js`, `dev-entry.test.js`.
- **2026-12-11 · r2284 · Random-area soak: TranslateStat reads hex like upstream
  (SOAK-1).** At the owner's request ("load random areas and check the game flow
  for errors"), 40 random BG2:EE areas each ran in their own process with the party
  walking ([audit](archive/audits/audit-area-soak-2026-12-11.md)). All 40 load, tick and path. One
  engine bug: `translateStat` matched numbers with `/^\d+$/`, but upstream's
  `valid_unsignednumber` is `strtoul(base 0)` (`Interface.cpp:4157`,
  `globals.h:210–215`), so SPLPROT.2da's hex stat `0x10a` resolved to `~0` and logged
  FATAL. It now uses the existing `validUnsignedNumber` port. The soak's STUCK reports
  were probe bugs: its flood fill read the raw ARE search map with no doors, and it
  dropped entrance-less areas on a wall. It now floods the engine's live
  `TileProps::QuerySearchMap` without DOOR_IMPASSABLE cells and labels the latter
  `SKIP`. The other lines are upstream-identical or data shape and are recorded in
  `known-issues.md`; SOAK-10 (PATHFINDER debug formatting, P4) is open.
  `r2284-translate-stat-hex.test.js`.
- **2026-12-11 · r2285 · Area soak batch 2; FindPath debug names its caller (SOAK-10).**
  Forty more random areas, with combat this time ([audit](archive/audits/audit-area-soak-2026-12-11.md)
  § Batch 2): no throws or breaches. The one fix is SOAK-10. The worker's
  `ActorPathContext` now carries the request's script name (`PathFinderScheduler.cpp:791–795`;
  `Map.findPath` sets it like `Movable.cpp:670`). `Point` gains upstream's
  `fmt::formatter` output `(x, y)` (`Region.h:236–262`), and the log formatter calls
  a class's own `toString` the way fmt picks a type's formatter; other objects keep
  the bounded snapshot. The soak now labels three probe artifacts `SKIP`: an entrance
  pocket closed by doors, a script-paused game (a `TextScreen` waiting on a window the
  probe cannot show), and an ARE with no entrance. SOAK-13 (24-bit heightmap
  conversion, P3) is open. `r2285-log-point-format.test.js`.
- **2026-12-11 · r2286 · Truecolour heightmaps convert like LoadImageAs8bit (SOAK-13).**
  OH5300HT.bmp is 24-bit. Upstream's `LoadImageAs8bit` (`AREImporter.cpp:148–163`)
  converts it through `SDL_ConvertSurfaceFormat(INDEX8)` (`SDLSurfaceSprite2D.cpp:115–124`).
  SDL's new palette is all white, so every pixel maps to index 0 and the elevation read
  (`:255–257`) is 255 everywhere. The port kept the default elevation and logged a wrong
  "raw indices" claim. `AreaView.loadImageAs8bit` gives the converted image. AreaView
  builds tile props with no video driver attached, so it cannot call the driver's
  `convertFormatTo`. The test therefore runs the same pixels through the `@grb/sdl`
  proxy's `SDL_ConvertSurfaceFormat` and requires an identical result.
  `r2286-heightmap-8bit.test.js`.
- **2026-12-11 · r2287 · Boot-order slice 3: `?save=` loads through `QF_LOADGAME`;
  HandleFlags waits for the async load (BO-6).** `DevStart` now follows
  `GUILOAD.LoadGamePress` exactly (`GUILOAD.py:135–150`). It finds the `?save=` slot among
  `GetSaveGames`, calls the new `setupLoadGame` service (`GemRB.LoadGame` →
  `Interface::SetupLoadGame`, `GUIScript.cpp:324–331`), then `StartLoadScreen` and
  `EnterGame`. The host's own save-folder reader is deleted. The work exposed BO-6 ([audit](archive/audits/audit-boot-order-2026-12-11.md)):
  upstream's `LoadGame` is synchronous, so `QF_ENTERGAME` in the same HandleFlags
  pass sees the loaded game (`Interface.cpp:845–884`). The port's `loadSavedGame` awaits
  its CRE and aux reads, and the pass entered the empty game instead. The fix
  is a recorded deviation at the thinnest seam. When `loadGame` returns a promise,
  `handleFlags` stops and `mainLoopFrame` only draws windows until it settles, like
  upstream's main loop blocked inside `LoadGame`. The next frame resumes the pass. A
  rejected load drops `QF_ENTERGAME` with a logged refusal; upstream would have aborted. BO-7
  (loading over a running game outside the host's session restart) is open.
  `r2287-async-loadgame.test.js`, `dev-entry.test.js`.
- **2026-12-11 · r2288 · IWD:EE area soak; the item loader gets its symbol seam
  (SOAK-17).** Thirty random IWD:EE areas loaded and ticked headlessly with no
  throw and no memory breach ([audit](archive/audits/audit-area-soak-2026-12-11.md), batch 3). One port bug:
  `importItem` reads `services.loadSymbol` for zzweaps.2da's race rows
  (`ITMImporter.cpp:43–58`), but `createGameDataServices` never put it in the bag. The boot
  now passes the same IDS adapter every other `loadSymbol` seam uses. The other new
  lines are data-true or probe artifacts, recorded in `known-issues.md`. BO-7's
  rationale (upstream swaps a new `Game`; the port fills the boot's game in place) is
  noted in the boot-order audit. `r2288-zzweaps-symbol.test.js`.
- **2026-12-11 · r2289 · BG:EE area soak: truecolour lightmaps and short TIS files
  (SOAK-22/23).** Thirty random BG:EE areas, no throw and no memory breach
  ([audit](archive/audits/audit-area-soak-2026-12-11.md), batch 4). Two port bugs:
  1. The lightmap now goes through the same `loadImageAs8bit` as the heightmap
     (`AREImporter.cpp:202`): truecolour AR0607LM lights actors white like upstream
     instead of black.
  2. A WED tile past a PVR TIS's end (AR4006: tile 70 of 70) now draws as upstream's
     zero-filled tile instead of throwing away the area. Recorded deviation: upstream's
     failed `Seek` leaves the reads at a stale position, which is undefined data and no
     contract to copy. It is logged once per bad tile.

  The missing WEDs of AR2623/2636/2638 are data-true. `r2289-lightmap-8bit.test.js`.

- **2026-12-11 · r2290 · BG2:EE combat soak: `translateStat` reaches STATS.IDS from
  every table reader (SOAK-25).** Forty random BG2:EE areas with movement and combat, no
  throw and no memory breach ([audit](archive/audits/audit-area-soak-2026-12-11.md), batch 5). One port bug.
  GameData's table readers and Spell's SPLFOCUS read called `translateStat` without
  services, so STATS.IDS-only names resolved to `~0`. Upstream's `TranslateStat` always
  has `core->LoadSymbol` (`Interface.cpp:4154–4170`). POLYSTAT's `ANIMATIONID` was the
  live case: shapechange lost that stat. They now pass the services bag (`loadSymbol`
  since r2288). The soak probe now runs `LoadGame(None)` first, so area scripts see a
  world map like in a real game (SOAK-26). `r2290-translate-stat-services.test.js`.
- **2026-12-11 · r2291 · BO-5 closed: IWD:EE's start flow checked against its own
  data.** Upstream has no IWD:EE game type, so the r2275 port extension, which runs
  `bg2/Start.py`, cannot be checked against an oracle flow. It was checked against
  the data instead ([audit](archive/audits/audit-boot-order-2026-12-11.md)). IWD:EE's START and GUICONN CHUs
  have BG2:EE's window sets. BALDUR.GAM, WORLDMAP.WMP and theme.mus ship, and there is no
  EXPMAP. Only `INTRO15F` was missing, so `RunStart2` now plays `INTRO` for IWD:EE, the
  movie classic IWD's own Start plays (`iwd/Start.py:30`). `r2281-start-entry.test.js`.
- **2026-12-11 · r2292 · Cursor follows captured motion and release (PTR-1, PTR-2).**
  The [pointer tracking audit](archive/audits/audit-pointer-tracking-2026-12-11.md) found a
  duplicate position in WindowManager. Drawing and reorder hit-testing now read
  EventMgr's shared position (`EventMgr.cpp:279–282,308–323`,
  `WindowManager.cpp:230–235,478–496`). Controller button release dispatches
  before clearing capture as in `WindowManager.cpp:430–436`.
  Both cases are pinned through EventMgr in `gui-windowmanager.test.js`.
- **2026-12-11 · r2293 · Resume the same save-load flag pass (ALF-1, ALF-2).**
  The [async save-load audit](archive/audits/audit-async-load-flags-2026-12-11.md) found that
  BO-6 swept timers while waiting and repeated the detach on resumption.
  Main and the direct flag pump now wait at LoadGame and continue from
  `Interface.cpp:853`. The async host seam discards the suspended pass at
  Interface teardown (`:676–699`), and the loader checks it still owns the
  active game before publishing (`:2607–2609`).
  `r2287-async-loadgame.test.js`, `dev-entry.test.js`.
- **2026-12-11 · r2294 · Incomplete save rejection and queued default load (ALF-3, ALF-4).**
  Load errors reject through one seam and suppress entry and script changes
  (`Interface.cpp:845–893,2614–2620`). The null holder uses the configured
  GAM and WMPs and restores an authored party when present
  (`Interface.cpp:2539–2545,2573–2587`, `GAMImporter.cpp:172–192`).
  IWD2 and PST hand their loads to SetupLoadGame (`GUIScript.cpp:324–331`).
  The optional version controls writing when SaveAsOriginal is enabled
  (`GAMImporter.cpp:70–81`). Headless pins use BG2:EE data, a synthetic
  authored party, and the IWD2/PST script facades.
- **2026-12-11 · r2295 · Failed save entry reaches the browser status (ALF-5).**
  The [async load audit](archive/audits/audit-async-load-flags-2026-12-11.md) traced both a
  missing save slot and a rejected queued load. The pre-game host now observes
  the failure at the load boundary (`Interface.cpp:2614–2620`) or in the dev
  recipe, releases its prepared windows, and uses the existing boot failure
  status. Both failures are pinned in `dev-entry.test.js`. A local BG2:EE
  browser check reached the missing-slot error, then started a random hero
  and entered AR0602.
- **2026-12-11 · r2296 · Preserve screen coordinates through viewport input (VIN-1, VIN-2).**
  The [viewport input audit](archive/audits/audit-viewport-input-2026-12-11.md) found missing
  View conversions for clicks at 100% zoom and for edge scrolling
  (`GameControl.cpp:1682–1704,2916–2927`). View now passes the screen
  position through touch and controller presses and releases, keeping
  touch modifiers (`View.cpp:773–809,814–833,846–851,875–880`).
  `gamecontrol-input.test.js` drives all three inputs through an offset
  game window and checks the unscaled edge calculation at 50% zoom.
- **2026-12-11 · r2297 · Mislead copies load the right class script (SOAK-34).** BG2:EE
  area batch 7 (40 areas, movement and combat) and the four content soaks over every
  key resource (1648 SPL, 2867 ITM, 172 STO, 4735 CRE) ran with no throw and no memory
  breach ([audit](archive/audits/audit-area-soak-2026-12-11.md), batch 7). Tracing the Mislead copy's
  `Invalid item equipped...` (upstream-identical: `CopySelf(true)` gives no fist) found the
  port bug: `fx_puppet_master` passes `ai = target->InParty != 0` when it sets a non-ally
  copy's `"{:.7}m"` class script (`FXOpcodes.cpp:6850–6851`), and `ai` selects `.BS` over
  `.BCS` (`GameScript.cpp:1816–1818`). The port had `!InParty`, so an enemy's illusion
  looked for a missing `.BS` and stood idle. The ProjectImage pin now records the flag.
  `GetActiveClass`'s log uses upstream's text, naming the actor. The spell and item soaks
  set max HP before HP (SOAK-35, a probe bug).
- **2026-12-11 · r2298 · Bard spell slots read by row label (MECH-1); mechanics sanity audit.**
  The owner asked for a recheck of gameplay mechanics. The
  [mechanics sanity audit](archive/audits/audit-mechanics-sanity-2026-12-11.md) checked the port's
  created characters against BG2:EE's own 2DA tables, for all 21 classes at six levels.
  THAC0, saves (including `CLSKILLS.SAVEBONUS`), lore and HP all match. HP matches once
  the delayed `checkHP` clamp has run, which upstream also needs (`Actor.cpp:2824–2833`).
  The wizard slots of the facade's chargen and level-up law (`core/CharGen.js`
  `setupSpellSlots`) were read by row **index**, copied from ReactivateBaseClass
  (`LevelUp.py:572`), while chargen's `SetupSpellLevels` (`Spellbook.py:648`) and level-up's
  `GetNewSpells` (`LevelUp.py:638–639`) read by **label**. MXSPLBRD starts at row "2", so
  every bard got the next level's slots. The wizard branch now reads by label over the
  table's own columns. `r2298-bard-spell-slots.test.js` pins it with a synthetic table and
  on retail BG2:EE, and fails without the fix. `soak-area.mjs` gained `INVARIANTS=1`:
  integer stats, in-bounds position, HP ≤ max and APR range on every actor every tick. It
  found no breach on 47 areas. `soak-{spells,items,dialogs}` gained `AREA=`/`FOE=` and
  fail loudly on a missing foe, so they run on BG:EE and IWD:EE. Those soaks are clean,
  apart from the unmounted SoD DLC (BGE-1). BG2:EE area batch 8 (40 areas) is clean.
- **2026-12-11 · r2299 · Lockpick and disarm XP; containers share the map's services (MECH-2, MECH-3).**
  The owner asked for a check of every mechanic. The second pass of the
  [mechanics sanity audit](archive/audits/audit-mechanics-sanity-2026-12-11.md) (§6) found these clean:
  - thief skill bonuses (SKILLRAC + SKILLDEX for every race and DEX value);
  - the logic of TryPickLock, TryDisarm, PickPockets and TryToHide;
  - the store price chain;
  - full upstream script-name coverage (triggers, actions and objects);
  - a save → reboot → load diff of game, area, actor, door, container and party state
    across two areas;
  - pause/resume.

  An interaction soak (a level-20 thief opening doors and removing traps in AR0602) found
  that every success shared 0 XP. The map services had no `getXPBonus` or
  `resetTargetMode`, which `Highlightable.cpp` reaches through `gamedata->` and `core->`.
  `Map.addContainer` built its own services bag without `displaymsg`, so container lock and
  trap messages were dropped. `mapServices` now supplies both seams. A container's bag now
  starts from the map's services, as `AREImporter` does for doors. `r2299-lock-trap-xp.test.js`
  pins a door lockpick (1550 XP at level 20) and a container disarm (3250) on retail
  BG2:EE, and fails without the fix.

- **2026-12-12 · r2300 · Combat pass; the soak harness runs the draw pass.** The owner
  confirmed continuing with fighting. Audit §7 found no engine bug:
  - kill XP sharing;
  - 15 retail duels (each kill shares exactly its `XPVALUE`; immunities, regeneration and
    Intelligence-drain death behave as in the original);
  - APR across 125 class/level/proficiency cases;
  - melee timing;
  - a 40-area fight soak.

  The soak harness was wrong in three places:
  - **Draw pass.** Melee damage rides the attack projectile, which fires on attack
    animation frame 8 (`Actor.cpp:7915–7931`), and frames advance only in the draw pass
    (`Map.cpp:1051`). `soak-area.mjs` and `soak-creatures.mjs` now call
    `updateDrawingState` on every actor each tick, as the combat tests do. Before this,
    every `FIGHT=1` soak logged hits that dealt no damage.
  - **HP grace period.** It now counts from each actor's first tick, because of the
    delayed checkHP clamp.
  - **APR bound.** The invariant now allows 0–40. APR is stored doubled and improved haste
    doubles it after the style bonus, so 26–28 is reachable.

  BO-7 stays open (r2288 reason).

- **2026-12-12 · r2301 · IWD:EE chargen portraits use IWD's `pictures.2da` (IWE-6).**
  A live walk of IWD:EE's start flow and chargen
  ([audit](archive/audits/audit-iwdee-chargen-2026-12-12.md)) found that the Appearance step showed only
  the empty portrait. The r2275 profile lets every bg2ee table replace the iwd one, so
  `pictures.2da` listed BG2's NPC portraits, which IWD:EE doesn't ship. The profile now
  keeps iwd's table, as r2279 did for `randitem.2da`. The choice is measured: across every
  overlapping table, `pictures.2da` was the clear outlier (1/48 bg2ee names resolve in
  IWD:EE, 20/20 iwd).
  - IWE-5 is disproven, and its `FocusWindow refused` text now says what it means: the
    window is not open.
  - IWE-7 (IWD:EE has no `S` small portraits) waits on an owner decision.
  - IWE-8 (`moverate.2da`) waits on a speed comparison.
- **2026-12-12 · r2302 · The created Shaman class button takes the slot below control 17 (IWE-9).**
  `GUICG2.py:45–49` creates the EE Shaman button at BG2:EE's literal (22, 416, 340, 32),
  because bg2ee's GUICG window 2 has no control 18. IWD:EE's window 2 is laid out
  differently, so the button landed under Barbarian and Shaman could not be picked. The
  literal is exactly "one pixel below the shifted control 17" on BG2:EE, so the port
  derives it that way: same numbers on BG2:EE, and a free slot on IWD:EE. The literal
  remains the fallback (rule 15: no BG2:EE layout baked in for other games).
  `r2302-class-shaman-slot.test.js` pins both games.
- **2026-12-12 · r2303 · IWD:EE scrollbar art is scaled down to its CHU size (IWE-2; owner decision).**
  IWD:EE redrew `GUISCRCW`/`GUISCRC` at 4× (64×88) for its own scaled `.menu` UI.
  GemRB's `ScrollBar::Init` widens a control to its widest frame (`ScrollBar.h:70–83`),
  so every CHU scrollbar drew 64 px wide over its list or text box. Upstream would do the
  same, which is why r2275 left it open. The owner has now asked for the fix. The seam is
  data plus one hook: the IWD:EE profile's `IWDEE_GUI_ART_SCALE` (`{GUISCRCW: 4, GUISCRC: 4}`),
  and the resource cache's `loadBamFactory`, which scales those factories' frames once
  through the ported `Video::SpriteScaleDown` (`AnimationFactory.scaleFramesDown`). No core
  GUI code checks the game (rule 15), and other games' tables are empty. Without a video
  driver (headless tools) the frames stay native and the cache logs it once per BAM. The
  set of scaled factories is a `WeakSet`, and the warning set is bounded by the table's
  keys (rule 21). `ROUNDBUT` stays at native size for now.
  `r2303-iwdee-gui-art-scale.test.js` pins it.
- **2026-12-12 · r2304 · `ROUNDBUT` joins the IWD:EE art scale table (IWE-2 closed).**
  The owner asked for the round buttons to be scaled like the scrollbars (r2303). IWD:EE's
  128×128 `ROUNDBUT` frames are the GUIOPT checkboxes, and they were clipped to their
  32×32 buttons, so every checkbox was invisible. The frames now go through the same
  once-per-factory `Video::SpriteScaleDown` at ratio 4. No code changed beyond the table
  entry and its test.
- **2026-12-12 · r2305 · Bound ability rolls and publish a complete set.**
  GUICG4.py:97–144 has no retry limit. To keep input responsive even with
  unreachable mod ranges or a stuck generator, GUICG4 checks the attainable
  3d6 range and allows 65,536 score draws per press across both loops. This
  safety limit can reject a very rare valid roll. On failure the engine logs
  the reason and keeps the previous scores and labels, or returns to CharGen5
  if no roll exists. The audit and gui-chargen-dispatch.test.js cover the
  fixed-score exception, the 75-point threshold and the live controls.
- **2026-12-12 · r2306 · IWD:EE movement rates (IWE-8).**
  Actor.cpp:399–429 notes EE animation INIs. GemRB lacks an iwdee profile.
  The port reads general.move_scale from the installed four-digit animation
  INI when the mounted table matches the inherited BG2:EE default. The
  per-boot lookup holds at most 256 rates or misses. Missing or invalid
  rates keep the normal table and frame fallback. Zero means stationary.
  The [audit](archive/audits/audit-iwdee-movement-2026-12-12.md) explains why substituting
  the classic IWD table would still give incorrect speeds.
- **2026-12-12 · r2307 · Kit carrying capacity.**
  GetMaxEncumbrance now loads optional encmod through GameData as in
  Actor.cpp:10368–10379. The regression test exercises named kit rows,
  percentage truncation, Strong Back and movement thresholds using a
  parsed 2DA. See the [audit](archive/audits/audit-encmod-2026-12-12.md).
- **2026-12-12 · r2308 · IWD2 domain spells and wizard scrolls.**
  Follow the four-argument actor call in GUIScript.cpp:8523–8525. Domain
  spells retain the level assigned by the cleric kit. IWD2 scrolls check
  the wizard book and skip the classic count limit. A character with
  mage levels learns into the wizard book (Spellbook.py:712–734,884–887).
  See the [spell learning audit](archive/audits/audit-domain-learning-2026-12-12.md).
- **2026-12-12 · r2309 · Scribing scrolls and identification feedback.**
  Use the existing LearnSpell and RemoveItem bindings for scrolls.
  The original GUI slot reaches RemoveItem, which reads the running game
  and translates the index once. PST feedback uses the flag-aware string
  reader and the PST close label (InventoryCommon.py:880–895,928–939).
  See the [audit](archive/audits/audit-scroll-inventory-2026-12-12.md).
- **2026-12-12 · r2310 · Record sheet ability tables.**
  Use the GUI ability binding for every row, including exceptional strength,
  and calculate reaction from the selected actor through GetReaction.
  PST uses the fighter name check for the warrior CON column. Classic BG2
  and BG2:EE tests check both the numeric rows and localized text.
  See the [audit](archive/audits/audit-record-ability-bonuses-2026-12-12.md).
  Priest bonuses use the total minus base slots. The classic demo lacks
  detection fonts so the label explicitly asks the flag-aware string binding
  to resolve its level tag. See the [priest slot audit](archive/audits/audit-priest-bonus-slots-2026-12-12.md).
- **2026-12-12 · r2311 · Level-up spell progression and reactivation.**
  The engine takes the window's spell changes before writing levels and
  applies them after the level write. Reuse its proficiency and spell
  callbacks for reactivation. PST and IWD2 keep their separate paths.
  Both BG2 editions recovered priest slots and spells after a class switch.
  See the [audit](archive/audits/audit-level-up-spell-commit-2026-12-12.md).
- **2026-12-12 · r2312 · Dual-class level-up and proficiency limits.**
  Preserve the three picker levels, including the former class, and skip
  HP updates until the advancing class surpasses it. Both the picker
  and engine use the active dual-class or combined multiclass rate.
  The window now reads proficiency limits from the shared kit table.
  See the [audit](archive/audits/audit-dual-level-up-2026-12-12.md).
- **2026-12-12 · r2313 · Classic proficiency screens.**
  Share the classic row control lookup between input and redraw. Use
  clasweap for eligibility and budget, profsmax for click limits, and
  translate BG1 stat IDs once when building the rows. Synthetic controls
  and tables exercise the classic games without retail installs.
  See the [audit](archive/audits/audit-classic-proficiency-windows-2026-12-12.md).
- **2026-12-12 · r2314 · Filtered skill allocation and localized records.**
  Follow the reference redraw's filtered skill list for the scrollbar
  and all button handlers. This corrects an upstream mismatch when a kit
  excludes a row. The BG:EE profile uses its own TLK references for
  four skill rows. BG:EE and IWD:EE records show the same split skills
  as their pickers. Verified saving Detect Illusion in three EE games.
  See the [audit](archive/audits/audit-skill-picker-2026-12-12.md).
- **2026-12-12 · r2315 · Automatic bard and ranger advancement.**
  Share the window's class checks and automatic skill rows with engine
  advancement. Save positive grants before the level write and leave
  manual allocations untouched. Compared the window and engine on
  classic BG2 demo, BG2:EE, BG:EE and IWD:EE.
  See the [audit](archive/audits/audit-automatic-level-skills-2026-12-12.md).
- **2026-12-12 · r2316 · Level-up results and Information button.**
  Use each game's localized results and spell-tier entries and resolve LEVEL on every line. Initialize Information at 1 per LevelUp.py:25 so the first press shows the overview and the next restores the gains.
  See the [audit](archive/audits/audit-level-up-result-text-2026-12-12.md).
- **2026-12-12 · r2317 · Class and resistance display in Records.**
  Expand class names and XP templates per class, retain the combined THAC0 format when the separate label is absent and select resistance labels by edition. The classic demo lacks the loose detection fonts, so the record view also checks the classic TLK for the spell template and missing late captions.
  See the [audit](archive/audits/audit-record-preview-2026-12-12.md).
- **2026-12-12 · r2318 · Derived class stats and effect refresh.**
  Rebuild class-derived stats once the new level layout is complete. Route no-argument refresh through ResetStats and keep the two-argument pass for callers with a prepared snapshot. Two refreshes of a +4 effect now keep Strength at 14 from a base of 10.
  See the [audit](archive/audits/audit-level-derived-stats-2026-12-12.md).
- **2026-12-12 · r2319 · Dual-class XP progress.**
  Share the advancing-class lookup with the level-up check. Show full earned XP on the new class and the level minimum on the former class. Keep the primary-class threshold and divided XP for multiclass characters.
  See the [audit](archive/audits/audit-dual-xp-progress-2026-12-12.md).
- **2026-12-12 · r2320 · SDL proxy input senders and web adapters.**
  The proxy now owns SDL's input bookkeeping through the senders a video backend calls:
  relative motion, click counts, key state and repeat, focus dedupe and text splitting
  (SDL_mouse.c, SDL_keyboard.c, SDL_windowevents.c, 2.30). The web adapter only translates
  host events. Video init starts text input as SDL_VideoInit does. The audio adapter keeps
  one script processor, and no instance clears the SDL error hook. Engine tests that need
  GemRB's StopTextInput give the display a refresh rate, since CreateSDLDisplay returns
  before the stop at 0 Hz, as upstream does.
  See the [audit](archive/audits/audit-sdl-web-adapters-2026-12-12.md).
- **2026-12-12 · r2321 · One SDL per page, reference-counted subsystems and controller lifecycle.**
  `apps/game` now makes one `createSDL()` that the audio and video plugins share, as GemRB
  links one libSDL2. The video side attaches through a new `setVideoHost()` seam.
  Subsystems use SDL.c's reference counts and implications. Controllers follow
  SDL_gamecontroller.c: init announces attached pads, removal recenters and then reports
  every joystick, and Emscripten's default mapping makes every pad a "Standard Gamepad".
  FINGERUP keeps the finger's last position, and only the owning device closes or pauses
  the audio output. A page that boots hidden now measures its refresh rate once visible,
  because GemRB leaves text input on at 0 Hz. Two older pins changed to the verified SDL behaviour: no device before
  SDL_INIT_JOYSTICK, and recenter events before REMOVED.
  See the [round-2 audit](archive/audits/audit-sdl-proxy-round2-2026-12-12.md).
- **2026-12-12 · r2322 · Display size in the host config.**
  Upstream builds the display from config.Width/Height (Interface.cpp:458–466), so
  SV_WIDTH/SV_HEIGHT always name the screen. The web host and the CHU harness built a
  1024×768 display and left the config at 640×480. GUIOPTExtra's Hidden options window
  (GUIOPTExtra.py:81) then shrank from 864×710 to 640×480, and
  ScrollView::ContentView::SizeChanged scrolled it to (−65, −190). That pushed the title,
  help and Done/Cancel off screen. Both hosts now pass the display size as Width/Height,
  and boot logs a mismatch. The ScrollView law is unchanged.
- **2026-12-12 · r2323 · One answer on every host.** A conformance test now serves one game
  tree from the Node, memory, File System Access, HTTP and save-overlay filesystems and
  requires identical answers. All hosts now split paths with the engine's `splitGamePath()`:
  `.` is dropped and `..` pops one component, as the OS does for GemRB's `access()`-first
  `ResolveCase` (VFS.cpp:349–372). A directory is never opened as a file
  (FileStream.cpp:50–66), and opened files carry their actual-case name. The web zlib
  codec reports consumed input as Node's does, finding the stream end from its Adler-32
  trailer, so `ZLibManager` seeks padding back in browsers too. The retired round-206
  `VideoService`/`AudioService`/`InputService` contracts and their unused stand-ins are
  deleted (rule 13). `platform-interface.md` now describes the engine, SDL and the
  remaining services. See the [audit](archive/audits/audit-platform-portability-2026-12-12.md).
- **2026-12-12 · r2324 · One input path and one video driver.** GemRB gives the video driver
  its one `EventMgr` at Init (Interface.cpp:1086–1092), and every event comes through
  `SDLVideoDriver::PollEvents`. The web host now does the same before the start menu. Until
  now, the pre-game screens took DOM events directly, so menus and chargen had none of SDL's
  click counting, key repeat, lock keys or text-input switching. The canvas-2D and Pixi
  drivers, their host input fallback and the DOM key translation are deleted (rule 13). The
  CHU harness page runs on an SDL display, and TrueType rastering lives in `font-face.js`.
  The first-click problem seen in the Claude browser pane was the pane: it never delivered
  the `mousedown`. See the [audit](archive/audits/audit-host-input-drivers-2026-12-12.md).
- **2026-12-12 · r2325 · Dual-class spell grants.** Validate the class switch before saving ranks and skills. Grant divine spells after removing the former class's casting and before the Wisdom refresh. The direct entry uses the same slot tables without selecting wizard spells. See the [audit](archive/audits/audit-dual-class-spell-grants-2026-12-12.md).
- **2026-12-12 · r2326 · Dual-class thief controls.** Use the BG2 window layout for Back and skill scrolling in BG:EE and IWD:EE. The [control audit](archive/audits/audit-dual-skill-scroll-2026-12-12.md) traces the point saved by the last visible button against DualClass.py:90–95,564–572 and LUSkillsSelection.py:170–179.
- **2026-12-12 · r2327 · Dual-class equipment.** Both engine and window callers supply DumpUnusableItems after the new saves are set (DualClass.py:126–146,236–238). The [equipment audit](archive/audits/audit-dual-equipment-2026-12-12.md) shows why the earlier inventory pass lost overflow. GUIScript.cpp:9351–9415 refuses a second drag, so a busy cursor stops the equipment pass to preserve its contents. Actors outside the party pass directly to the usability check.
- **2026-12-12 · r2328 · Records labels.** Use the edition's level-drain warning across all class layouts (GUIREC.py:316–390). Share BG:EE's stock biography between character creation and Revert so Done preserves its original reference (bg2/CharGenEnd.py:103–110, GUIRECCommon.py:308–400). The [Records audit](archive/audits/audit-records-labels-2026-12-12.md) lists the dialog.tlk references for both fixes.
  Use the BG2 GUI layout for proficiency selection, display and reactivation on BG:EE and IWD:EE. The eight legacy IDs overlap health and defense stats. Direct switches store former ranks using the same routine as the picker. See the [proficiency audit](archive/audits/audit-dual-proficiency-stats-2026-12-12.md).
- **2026-12-12 · r2329 · Signed character stats.** Read skill values, saving throws, AC, lore and resistances through GetPlayerStat (GUIScript.cpp:6132–6136). The [signed stats audit](archive/audits/audit-signed-stats-2026-12-12.md) shows how a penalty consumed the entire skill budget before the first press (LUSkillsSelection.py:279–296). Compare signed snapshots for Level Up gains (LevelUp.py:86–91,373–388).
- **2026-12-12 · Archive and original plan deleted.** Owner directive: remove `_archive_/` (old web UI, e2e suites, Playwright config, old scripts, FNT copy, legacy `@grb/sim`) and the outdated `_plan_/plan.md`. Both last exist in `26dbfabf`; recover a file with `git show 26dbfabf:<path>`. Ledger rows that name `_archive_/…` paths stay as historical hints, so the port-status hygiene check and `port-ledger-targets.test.js` no longer test those paths on disk. Doc links into the archive became plain path references, and biome, Prettier, gitignore and the gate skip lists no longer mention either folder.
- **2026-12-12 · Host shadow census merged.** The r2234 `apps/game/r2234-hud-shadow.test.js` checked the same law as `host-facade-shadow.test.js` (r2113), so its runtime check against the booted `guiScriptSvc()` moved into that file and the duplicate was deleted. The source scan cannot see facade members missing from the `const svc = {` literal, so the runtime check stays. Each bag's allowlist must now match exactly instead of acting as an upper bound. That exposed a stale HUD entry, `gameSelectPCSingle`, which `gui-window.js` no longer declares, so it was removed.
- **2026-12-12 · r2330 · Pause freezes game animations.** `Animation` now reads one
  engine-wide freeze probe (`setAnimationFreezeProbe`), installed the same way as the clock.
  `Interface.js` installs its `isFreezed` (Interface.cpp:1887–1890) at module load, so every
  `gameAnimation` holds its frame during a pause and resumes without skipping
  (Animation.cpp:55–124). Before this, actors, area animations, water, VVCs, projectile sprites
  and the clock gear kept moving. Before the first GameLoop, `update_scripts` is false
  (Interface.h:342), so game animations start frozen, as they do upstream. Boot also gives
  `Projectile::Update` its freeze gate, the controller START button reaches `TogglePause`,
  and the host pause action uses the same unforced toggle, which a cutscene refuses. Nine
  real-data tests called `GlobalTimer::Update` directly, without GameLoop, a state upstream
  cannot reach. Their projectiles and VVCs froze, so after boot they now call `setUpdateScripts(true)`
  (the harness was wrong, rule 13). See the [audit](archive/audits/audit-pause-2026-12-12.md) and
  [`mechanics/pause.md`](mechanics/pause.md).
- **2026-12-12 · r2331 · Pause audit, round 2.** One `HandleAutopauseForVisible`: `#setPriority`
  now calls the public method, as `Map.cpp:2412,2426` do, and the private copy that actually
  ran is deleted (PAU-5). The rest of round 2 was clean. Soft pause is refused in dialogs as
  well as cutscenes (`InCutSceneMode(checkDialog = true)`, Interface.h:457). EndDialog clears
  the player's pause. Top windows save and restore it. Every GUI-script `GamePause` call and
  all 14 autopause callers match. Wall-clock timers (projectile travel, walk sounds, talk
  circles) keep running through a pause, as upstream's do. `mechanics/pause.md` now records
  this. See [round 2](archive/audits/audit-pause-2026-12-12.md#round-2--transitions-gui-scripts-autopause-wall-clock-timers-r2331).
- **2026-12-12 · r2332 · On-screen text and the GameControl facade.** `GameControl.setDisplayText`
  gains the HCStrings overload (GameControl.cpp:2882–2885) through a `getHCString` seam. The boot
  facade and the DisplayMessage services now supply `setDisplayText`, so SetPause, journal changes,
  XP changes and centred messages reach the ONSCREEN_TEXT line (PST). The four callers had been
  dead behind `?.()` (PAU-6). A scan of every `?.()` call made through the bags that hold the facade
  found three more dead laws: the actor's target reticle and the map's destination reticles were never
  drawn, and Bash never set the Attack target mode (GCF-1…3). The facade now delegates those calls, and
  the actor reticle reads `Selectable::Over` (GCF-4). See the
  [facade audit](archive/audits/audit-gamecontrol-facade-2026-12-12.md).
- **2026-12-12 · r2333 · Engine service bags.** A probe wrapped the actor, map and game bags in
  recording proxies through a demo melee and listed every member read but not supplied. Of the 25,
  one law was dead: the "HP Over Head" option (Actor.cpp:7907) read `services.getDictionary`, which the
  actor bag never carries. It now reads Interface's dictionary directly, like "GUI Feedback Level"
  (CHU-98) and "Gore". The rest are overrides with ported fallbacks. See the
  [bag audit](archive/audits/audit-engine-bags-2026-12-12.md).
- **2026-12-12 · r2334 · EE water and 32-bit grey (owner-approved deviations, rule 25).**
  On BG2:EE, PVRZ water cells swap the roles of the primary and secondary tiles, so
  GemRB's classic `DrawOverlay` order drew water over the shoreline terrain as squares. A
  layered cell with a 32-bit primary is now composed as NearInfinity's
  `TilesetRenderer.drawTileBlended` does: the water, then the secondary at half alpha,
  then the primary blended over both. GemRB's default build shades only palettes, so the EE
  pause grey and dream sepia missed every 32-bit floor tile. `SDLTextureSprite2D` now draws
  a shaded twin texture with the same `ShaderGreyscale`/`ShaderSepia`, kept only while the
  effect is on. Classic 8-bit data keeps GemRB's paths. The new
  [mechanics/rendering.md](mechanics/rendering.md) is the maintained page. See the
  [audit](archive/audits/audit-ee-water-grey-2026-12-12.md).
- **2026-12-12 · Docs archive pass (owner directive, rule 25).** All 146 dated
  `audit-*.md` reports moved from `docs/engine/` into
  [`archive/audits/`](archive/README.md#audit-reports), where rule 20 now writes new ones.
  So did the GemRB test-suite audit. Archived as superseded or historical: the web-UI hint
  mine, the constant-table and core-absorption audits, the test memory report, the full-port
  roadmap (port-status and the ledger now point at `remaining-parts-plan.md`), the PixiJS
  plan and the old slice procedure. The `testing-areas.md` redirect stub is deleted, and
  `test-zones.md` is the catalogue. Every relative link and every `docs/engine/audit-…` path
  in code comments was rewritten, so `docs/engine/` keeps 19 living documents. Next:
  `specs/` merges into `mechanics/` topic by topic.
- **2026-12-12 · `specs/` merged into `mechanics/` (owner directive, rule 25).** The 59
  subsystem specs moved into `docs/engine/mechanics/`, so it is the one home for rendering
  and gameplay-mechanics knowledge. `specs/inventory.md` became `item-icons-and-trade.md`
  because `mechanics/inventory.md` already existed. Three pages that were audits rather
  than law (`feature-audit`, `bg2-new-game-audit`, `map-load-referee`) went to
  `archive/audits/`. `mechanics/index.md` now lists the gameplay pages in play order, then
  the engine-law pages by subsystem; `overview.md`'s spec index is a pointer to it.
  `check-spec-cites` scans `mechanics/` (2980 cites, 0 unresolvable), and every link and
  every `specs/` path in code, scripts and rules 10 and 25 is rewritten. Next: merge the
  short gameplay overviews with the engine-law pages they summarise, topic by topic.
