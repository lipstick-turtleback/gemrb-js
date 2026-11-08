# Banter & area comments — the timer law (dug, not yet ported)

Status: **dug from upstream, no sim port yet** (AGENTS.md "next"). Everything
below was read out of `_blobs_/gemrb-master` once; future rounds cite this
file, not the C++ (AGENTS.md rule 10). The open questions at the end still
need their own dig when the port lands.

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

## CheckPartyBanter — `core/Game.cpp:2496–2543`

Early-outs, in order: fewer than 2 party members → false;
`BanterBlockFlag || BanterBlockTime > GameTime` → false;
`core->InCutSceneMode()` → false; `CombatCounter != 0` → false.

Timing/probability come from the override-loadable table **`banttimg`**
(named columns, single `"VALUE"` row — `Game.cpp:2511–2516`; upstream
admits "some guessing is involved and we don't use REPLAYDELAY at all",
`:2513`):

1. `GameTime % FREQUENCY != 0` → false (banters only on exact multiples).
2. `RAND(1,100) > PROBABILITY` → false.
3. Originator: `PCs[RAND(1,size)-1]`; must be in the current area.
   Repeat guard: if it is the same actor as the previous banters'
   originator (a `static prevPC`), `RAND(1,100) > SPECIALPROBABILITY`
   → false — repeating actors need the _special_ roll.
4. Target scan `PCs[offset … offset+size]` (mod size, so the ring starts
   just after the originator): skip `pc == originator`, skip
   `MC_EXPORTABLE` in `IE_MC_FLAGS` (non-NPC "exportable" members), skip
   actors in another area, skip actors failing `ValidTarget(GA_SELECT)`
   (immobile/impeded). The **first** surviving candidate is the partner —
   `bantered = originator->GetPartyComment(pc)`; loop breaks immediately.
5. Returns whatever `GetPartyComment` returned.

## GetPartyComment — `core/Scriptable/Actor.cpp:3710–3741`

- If the **`RANDOM_BANTER_DIALOGS`** script flag is set (flag name string
  `"RandomBanterDialogs"`, `core/Interface.cpp:1478`) →
  `HandleInteractV1(target)` and return true (whole scripted banter
  dialogs, the V1-style path).
- Else `CheckInteract(scriptName, target->GetScriptName())` consults
  **`INTERACT.2DA`** (row layout not yet dug):
  - `I_NONE` → false (nothing between these two scripts).
  - `I_DIALOG` → sets the game's `LastTalker` to the target's GlobalID and
    pushes `Interact([-1])` (`GenerateActionDirect` +
    `AddActionInFront`) onto the originator — i.e. banters run as a normal
    `Interact()` dialog on the script engine, not as printed strings.
  - otherwise (compliment/insult/etc.) → `Interact(type)`; the target gets
    a response: `I_COMPLIMENT` makes it answer `I_COMPL_RESP`, `I_INSULT`
    `I_INSULT_RESP`; return true.

The comment/one-liner strings therefore ride the **dialog system**
(`InterDA`-style tables — not yet dug), and `VerbalConstant(vc)` (area
comments) rides the verbal2da/TLK pipeline.

## CheckAreaComment — `core/Game.cpp:2545–2574`

Early-outs: `CombatCounter`, cutscene. Then `GameTime % 600 != 0` → false
(one slot every 10 minutes of game time) and `RAND(1,100) > 16` → false —
"yep, the original used 16 %" (`:2551`, hardcoded). Random PC (static
`prevPC` repeat guard: same actor as last comment needs `RAND(1,10) == 1`).
Loads `comment` (optional override table; missing → return). Scans rows
**bottom-up** (`while (rows--)`), first row whose column-0 area-type mask
intersects `Map::AreaType` wins: it speaks `VerbalConstant(vc)` where
`vc = col1`, plus **`vc++` if col2 ≠ 0 and it is currently night**
(`QueryFieldSigned(rows,2) && !IsDay()`, `:2568–2570`).

## BanterBlock — how scripts mute banters

Members `BanterBlockFlag` / `BanterBlockTime` (`core/Game.h:241–242`);
the time one decrements itself once per world tick (`Game.cpp:1633–1634`,
guarded by `if (BanterBlockTime)`). Both are set directly by script
actions `BanterBlockFlag([I])` / `BanterBlockTime([I])`
(`core/GameScript/Actions.cpp:7701–7709`; name strings
`GameScript.cpp:531–532`). `GSUtils.cpp:1255` also refuses something
while either is set (context not dug).

## Demo data reality (measured 2026-11-08, scheduler probe)

The BG2 demo install ships **no `banttimg.2da`, no `comment.2da`, no
`interact.2da`** (not in `override/`, not resolvable through any BIF). With
a one-PC demo party, `CheckPartyBanter` early-outs at the party-size check
anyway. So on the demo neither feature can ever speak — a sim port is for
engine fidelity and will be unit-tested with synthetic tables (same
pattern as the other table-driven sims), not e2e-visible.

## Open questions for the port round

1. `CheckInteract` + `INTERACT.2DA` row layout (script-pair → interaction
   type), `Interact()` dialog resolution (`InterDA`?), `HandleInteractV1`.
2. `VerbalConstant`: verbal2da / verbal enum → TLK string; which TLK does
   the demo actually need for comments (moot without `comment.2da`).
3. `CombatCounter` semantics (who increments/decrements it).
4. `CheckBored` (the third tick citizen).
5. Sim-side scope: does our sim game state carry a world `GameTime` tick
   counter and a PCs list with `MC_EXPORTABLE`-equivalent flags today?
   (walk-sim boots a solo chargen PC; party model likely lands with
   joinable NPCs.)
