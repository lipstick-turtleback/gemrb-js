# Banter & area comments — the timer law (dug, now ported)

Status: **dug from upstream and ported to sim** (`packages/sim/src/banter.js`,
2026-11-08). Everything below was read out of `_blobs_/gemrb-master`; future
rounds cite this file, not the C++ (AGENTS.md rule 10).

## The tick — where banters live in the world clock

`core/GlobalTimer.cpp:170–182`, once per world-time tick (the timer that
`AdvanceTime` measures, "affected by effects, actions, etc" — not real
seconds):

```
game->AdvanceTime(1);
if (!game->CheckPartyBanter()) game->CheckAreaComment();
game->CheckBored();
```

Party banter has priority over the area comment, but "happens half of the
time, at most" (upstream comment `GlobalTimer.cpp:177`). The whole block is
skipped while a dialog is open with `DF_FREEZE_SCRIPTS` (same function).
`CheckBored` is out of scope here (not yet dug).

## Table orientation law: `QueryField(row, column)` is **row-first**

`core/TableMgr.h:51` — `QueryField(const key_t& row, const key_t& column)`.
So `bantTiming->QueryFieldSigned("FREQUENCY", "VALUE")` reads **row
"FREQUENCY", column "VALUE"**, and `CheckInteract`'s
`QueryField(talker, target)` reads **row = talker's script name, column =
target's script name**. Our `Table2da.getField(rowName, column)` is
already row-first and matches.

## CheckPartyBanter — `core/Game.cpp:2496–2543`

Early-outs, in order: fewer than 2 party members → false;
`BanterBlockFlag || BanterBlockTime > GameTime` → false;
`core->InCutSceneMode()` → false; `CombatCounter != 0` → false.

Timing/probability come from the override-loadable table **`banttimg`**
(named **rows**, one `"VALUE"` column — `Game.cpp:2511–2516`; upstream
admits "some guessing is involved and we don't use REPLAYDELAY at all",
`:2513`): rows `FREQUENCY`, `PROBABILITY`, `SPECIALPROBABILITY` (+ unused
`REPLAYDELAY`). Upstream asserts the table exists (crash on debug);
missing → our port skips banters (documented deviation).

1. `GameTime % FREQUENCY != 0` → false (banters only on exact multiples).
2. `RAND(1,100) > PROBABILITY` → false.
3. Originator: `PCs[RAND(1,size)-1]`; must be in the current area.
   Repeat guard: if it is the same actor as the previous banters'
   originator (a `static prevPC`), `RAND(1,100) > SPECIALPROBABILITY`
   → false — repeating actors need the _special_ roll.
4. Target scan `PCs[offset … offset+size]` (mod size, so the ring starts
   just after the originator): skip `pc == originator`, skip
   `MC_EXPORTABLE` (`0x0800`, `includes/ie_stats.h:188`) in
   `GetBase(IE_MC_FLAGS)` (non-NPC "exportable" members), skip actors in
   another area, skip actors failing `ValidTarget(GA_SELECT)` (immobile /
   impeded). The **first** surviving candidate is the partner —
   `bantered = originator->GetPartyComment(pc)`; loop breaks immediately.
5. Returns whatever `GetPartyComment` returned.

## GetPartyComment — `core/Scriptable/Actor.cpp:3710–3741`

- If the **`RANDOM_BANTER_DIALOGS`** script flag is set (flag name string
  `"RandomBanterDialogs"`, `core/Interface.cpp:1478`) →
  `HandleInteractV1(target)` and return true (whole scripted banter
  dialogs, the V1-style path). BG2SoA/ToB have it **off** (`gemrb.ini:144
  RandomBanterDialogs = 0`; BGEE's is 1 — "randomly activated (BG1) rather
  than explicitly scripted (BG2)", `docs/engine/gemrb_ini.txt` :540).
- Else `CheckInteract(scriptName, target->GetScriptName())` consults
  **`INTERACT.2DA`** (see below):
  - `I_NONE` → false (nothing between these two scripts).
  - `I_DIALOG` → sets `objects.LastTalker` to the target's GlobalID and
    pushes `Interact([-1])` (`GenerateActionDirect` + `AddActionInFront`)
    onto the originator — i.e. banters run as a normal `Interact()` dialog
    on the script engine, not as printed strings.
  - otherwise (compliment/insult/etc.) → `Interact(type)`; the target gets
    a response: `I_COMPLIMENT` makes it answer `I_COMPL_RESP`, `I_INSULT`
    `I_INSULT_RESP`; return true.

## I_* interaction types — `core/Scriptable/Actor.h:160–166`

`I_NONE 0, I_INSULT 1, I_COMPLIMENT 2, I_SPECIAL 3, I_INSULT_RESP 4,
I_COMPL_RESP 5, I_DIALOG 6` (C `#define`s, not an enum).

## CheckInteract — `core/Scriptable/Actor.cpp:3661–3699`

Loads table `interact`; missing → `I_NONE`. Reads
`QueryField(row = talkerScript, column = targetScript)` (row-first, see the
orientation law). Cells:

- BG2 single-char cells: `'*'`→`I_DIALOG`, `'s'`→`I_SPECIAL`,
  `'c'`→`I_COMPLIMENT`, `'i'`→`I_INSULT`, `'I'`→`I_INSULT_RESP`,
  `'C'`→`I_COMPL_RESP`, anything else → `I_NONE`.
- PST multi-char cells (cell length > 1): `x = Roll(1,(len+1)/2,-1)*2`
  picks a random even cell index, `offset = value[x+1]-'0'` clamped ≤ 3
  and shifted `<< 8`, added to the type for `s/c/i/I/C` (the `0xff00`
  "fixed slot" selector, skipped by `'` and `*`). BG1/BG2 tables never use
  multi-char cells → port skipped (documented in code).

## Actor::Interact(int type) — `core/Scriptable/Actor.cpp:3514–3552`

`(type & 0xff)` picks a **verbal constant slot** (not a dialog!):
`I_INSULT → Verbal::Insult (44)`, `I_COMPLIMENT → Compliment (47)`,
`I_SPECIAL → Special (50)`, `I_INSULT_RESP → Resp2Insult (58)` with
`queue = true`, `I_COMPL_RESP → Resp2Compliment (55)` with `queue = true`,
`default → return` (so `I_DIALOG`/`I_NONE` never get here). `I_DIALOG`
never reaches `Interact(int)` — `GetPartyComment` turns it into the
`Interact(script)` script action instead. Then:

- PST style (`type & 0xff00`): `start += ((type & 0xff00) >> 8) - 1`,
  `choices = 1` (fixed slot).
- BG style: `choices = 3` (random slot out of three — `VerbalConstant`
  picks among the 3 non-empty entries).

Finally `VerbalConstant(*start, choices, queue ? DS_QUEUE : 0)`.

## Verbal enum — `core/Scriptable/Actor.h:382+`

Slots used here: `AreaForest 21, AreaCity 22, AreaDungeon 23, AreaDay 24,
AreaNight 25` — "these 5 are handled through comment.2da /
Actor::GetAreaComment" (source comment); `Insult 44, Compliment 47,
Special 50, Resp2Compliment 55, Resp2Insult 58`; `Die 19` is the
state-guard exemption (see below).

## VerbalConstant pipeline — `Actor.cpp:3562–3612`, `2150–2164`

`VerbalConstant(Verbal start, int count = 1, int flags = 0)`:

1. `start = VCMap[start]` — `VCMap` starts as identity and is remapped by
   optional table **`vcremap`** (row i: col0 = from-slot, col1 = to-slot;
   out-of-range entries skipped, `Actor.cpp:2150–2164`).
2. Unless `start == Verbal::Die`, bail when
   `Modified[IE_STATE_ID] & STATE_CANTLISTEN`
   (`= (CANTSEE|STUNNED|MINDLESS) ^ (CHARMED|FEEBLE) = 0x80080fef`,
   `includes/ie_stats.h:140`) — "can't talk when dead".
3. `flags ^= DS_CONSOLE | DS_SPEECH | DS_CIRCLE` (toggle off; XOR because
   no caller ever passes them).
4. **PC-with-SoundSet branch**: walks `start…start+count` backwards, tries
   `GetVerbalConstantSound` (resref `"<SoundSet><slot:02d>"`,
   `Actor.cpp:9068`), plays the first `.wav`/`.ogg` that exists via
   `DisplayStringCoreVC(..., flags | DS_CONST | DS_RESOLVED)`.
5. **Everyone else**: `GetVerbalConstant(start, count)` = the random pick
   among the **leading run of valid** `StrRefs[slot]` in `[start,
   start+count)` (stops at the first `INVALID`, then `RAND` among the rest,
   `Actor.cpp:3562–3573`); `DisplayStringCore(str, flags)`.

**Open finding (dead upstream for BG2):** `Actor::StrRefs`
(`EnumArray<Verbal, ieStrRef>`, `Actor.h:467`) has **no loading code
anywhere** in GemRB core (greps for `verbal2da`/`LoadVerbal`/`StrRefs =`
hit nothing but the declaration and reads). So the non-PC verbal path can
only ever resolve for callers that populate `StrRefs` themselves (PST
creatures, mods) — BG2 verbal constants ride almost exclusively on the
SoundSet branch (audio, no text). Our sim has no audio: verbal refs are
an explicit **actor seam** (`actor.verbalRefs`, synthetic in tests), and
the SoundSet branch is a documented no-op.

## DisplayStringCore subtitles law — `core/GameScript/GSUtils.cpp:468–492`

`Subtitles` is an engine dictionary var (GUI option). If it is **off**:
`ONSCREEN_TEXT` (PST) **or** (`ST_ACTOR` sender without subtitles) clears
`DS_CONSOLE` (`:487–491`) — i.e. in BG2 without subtitles, an actor's
verbal constant is **audio only, no console text**. With it on,
`DS_CONSOLE` is added (visible speakers only, `:476–483`). Our port
implements this inside `banter.js` (`game.subtitles`, default off) as
banter is the only consumer until DisplayStringCore grows it fully.

## BeginDialog / `BD_INTERACT` — `core/GameScript/GSUtils.cpp:1109–1363`

`GameScript::Interact` (the `Interact` script action,
`Actions.cpp:2331–2334`) is `BeginDialog(Sender, parameters,
BD_INTERACT | BD_NOEMPTY)`; `BD_INTERACT = 4` "banter dialogs"
(`GameScript.h:281`). Flow, banter-relevant guards in order:

1. `tar = GetStoredActorFromObject(Sender, params, GA_NO_DEAD)`; the
   **script of the sender** is the speaker (`BD_OWN` not set), sender must
   pass `IF_VISIBLE`, target must be `ST_ACTOR` and not `STATE_DEAD`.
2. Swap rule: `protagonist = GetPC(0, false)`; swap speaker↔target when
   `target == protagonist`, or when `speaker != protagonist &&
   target->InParty`.
3. `gc->InDialog()` → abort ("Dialog cannot be initiated because there is
   already one") — banter lacks `BD_INTERRUPT`.
4. `core->SetCutSceneMode(false)` — starting a dialog ends cutscenes.
5. `BD_INTERACT` block (`:1253–1271`): **`game->BanterBlockFlag ||
game->BanterBlockTime` → silent abort** ("Banterblock disabled
   interaction.") — note the bare-truthiness check here vs the `>
   GameTime` comparison in `CheckPartyBanter`. Then
   `Dialog = LoadTable("interdia")->QueryField(speaker->GetScriptName(),
   Expansion() == GAME_TOB ? "25FILE" : "FILE")` — **`INTERDIA.2DA`** rows
   are speaker script names, columns `FILE` (SoA) and `25FILE` (ToB).
6. Target busy check (`IF_NOINT` or a pending action) → red "TARGET busy"
   (banter is not interruptible); turn-to-face each other
   (`SetOrientation` + `SetStance(IE_ANI_READY)`); `DF_INTERACT` is set on
   the dialog (`:1349–1351`) so the journal records
   `NumTimesInteracted` instead of `TalkedTo`.
7. `dialoghandler->InitDialog(speaker, tar, Dialog)`; on failure
   `if (!(Flags & BD_NOEMPTY))` prints "Nothing to say" — **banter uses
   `BD_NOEMPTY`, so an empty INTERDIA row aborts silently**.
   `Sender->ReleaseCurrentAction()` always.

Sim port: `banter.js:beginBanter` (guards + swap + INTERDIA lookup +
`openDialog`); `game.lastTalker`/`actor.lastTalker` already exist via the
dialog port (`dialog.js:566–570`). The `Interact` script action itself
(compiled-BCS entry point) lands with the generic script seam — banter
calls `beginBanter` directly.

**Script-action entry — `beginConversation` (rounds 62–63, corrected).**
`Dialogue` (0x08, `Actions.cpp:2045`) = `BeginDialog(BD_SOURCE |
BD_TALKCOUNT | BD_CHECKDIST)`; `StartDialogueNoSet` (0xc6, `Actions.cpp:2317`)
= `BD_TALKCOUNT | BD_SOURCE` — the only difference is the 40 px approach
limb (`MAX_OPERATING_DISTANCE + BG2's IE_DIALOGRANGE = 0`, GSUtils.cpp:1183;
both actions AF_BLOCKING, `GameScript.cpp:624/1047` — the approach-hold
"re-check next pass" returns `undefined` from the action handler). Laws the
sim had backwards and now pins:

1. **Swap first, file after**: the speaker↔target swap (protagonist rule,
   `:1162–1166`) decides who the **UI** talks to, but the dialog **file**
   comes from the **Sender** (`Actor::GetDialog`, `Actor.cpp:6487`, no
   BD_OWN) — taking it from the post-swap speaker handed the PC's own resref
   and the open silently dropped.
2. **BD_TALKCOUNT lands on the InitDialog _target_** — the NPC whose file
   plays (`DialogChooseInitial`, `DialogHandler.cpp:233–241`) — and only
   once an initial state was found; incrementing the speaker instead is
   wrong. (`SetNumTimesTalkedTo` ignores its object operand and writes the
   sender — different trigger, `Actions.cpp:3661`.)
3. Busy checks run on the **pre-swap** names: listener `IF_NOINT` + a
   queued-but-not-current action refuses (`:1264–1271`); without swap and
   without BD_INTERRUPT any current-or-queued action on the operand refuses
   (`:1292–1297`), while a swapped pair skips it (upstream comment: a swapped
   speaker must not be blocked). `game.activeDialog` already set ⇒ release
   ("Dialog cannot be initiated", `:1205–1216`; neither flag carries
   BD_INTERRUPT).
4. `BD_SOURCE` here resolves through the Actor's dialog slot, not the
   action's quoted string — deviation: the compiled `Dialogue("dl", O:)`
   string is not consulted yet (no disc script exercises it differently from
   the CRE's own dialog slot).

## CheckAreaComment — `core/Game.cpp:2545–2576`

Early-outs: `CombatCounter`, cutscene. Then `GameTime % 600 != 0` → false
(one slot every 10 minutes of game time) and `RAND(1,100) > 16` → false —
"yep, the original used 16 %" (`:2551`, hardcoded). Random PC (own static
`prevPC` repeat guard: same actor as last comment needs `RAND(1,10) == 1`).
Loads `comment` (optional table; missing → return). Scans rows
**bottom-up** (`while (rows--)`), first row whose column-0 area-type mask
intersects `Map::AreaType` wins; its speaker says
`VerbalConstant(vc)` with `vc = col1`, and **`vc++` when col2 ≠ 0 and it
is currently night** (`QueryFieldSigned(rows,2) && !IsDay()`,
`:2568–2570`). `vc` values are the `Area* 21–25` verbal slots.

## Game::IsDay — `core/Game.cpp:2241–2249`

`hour = GetHour(GameTime)`; `return !(hour < 6 || hour > 20)` — day is
**6:00–20:59 inclusive** (dawn counts as day).

## BanterBlock — how scripts mute banters

Members `BanterBlockFlag` / `BanterBlockTime` (`core/Game.h:241–242`).
Both are set to the action's **raw int0 parameter** by script actions
`BanterBlockFlag([I])` / `BanterBlockTime([I])`
(`core/GameScript/Actions.cpp:7701–7709`; name strings
`GameScript.cpp:531–532`) — the time is NOT "duration from now"; it's an
absolute-ish GameTime stamp. Additionally `BanterBlockTime` self-decrements
once per world tick (`Game.cpp:1632–1634`, guarded by `if
(BanterBlockTime)`, right after `StateOverrideTime--`), while
`CheckPartyBanter` compares `BanterBlockTime > GameTime` (`:2502`) and
`BD_INTERACT` compares bare-truthiness (`GSUtils.cpp:1255`) — so after a
script sets it to a GameTime-ish value, the decrement drags it below
GameTime (banters re-enabled) while it can also gate the next
Interact-action. Port keeps all three quirks verbatim.

## Demo data reality (measured 2026-11-08, scheduler probe)

The BG2 demo install ships **no `banttimg.2da`, no `comment.2da`, no
`interact.2da`, no `interdia.2da`, no `vcremap.2da`** (not in
`override/`, not resolvable through any BIF). With a one-PC demo party,
`CheckPartyBanter` early-outs at the party-size check anyway. So on the
demo neither feature can ever speak — the sim port is engine fidelity and
is unit-tested with synthetic tables (same pattern as the other
table-driven sims), not e2e-visible.

## Still not dug

1. `ValidTarget(GA_SELECT)` full table semantics (only its role matters
   here; sim approximates with "alive").
2. `CheckBored` (the third tick citizen).
3. `IF_NOINT`/busy-check internals of BeginDialog step 6 (sim checks the
   pending action queue only).
