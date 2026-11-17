# Spec: dialog (DLG format + DialogHandler runtime)

Ground truth: `plugins/DLGImporter/DLGImporter.cpp`, `core/Dialog.h`,
`core/Dialog.cpp`, `core/DialogHandler.cpp` (all read verbatim this round),
plus the `StartDialogue` script action (`GameScript/GSUtils.cpp` ~:1109).
The original engine runs the same conversation-graph model; GemRB's Python
GUI draws the window — that part we replace with a JS overlay.

## 1. DLG V1.0 file format (verified)

```
"DLG V1.0"(8)
dword StatesCount
dword StatesOffset          # BG2 sets 0x34 → version 104 (has Flags);
dword TransitionsCount          # else version 100 (no Flags field)
dword TransitionsOffset
dword StateTriggersOffset
dword StateTriggersCount
dword TransitionTriggersOffset
dword TransitionTriggersCount
dword ActionsOffset
dword ActionsCount
dword Flags                 # BG2 only: dialog-level flags
```

**State record — 16 B** at `StatesOffset + i*16`:
`strRef`(player-visible state text), `firstTransitionIndex`,
`transitionsCount`, `triggerIndex` (→ state condition; the `Order` map is
built as `Order[triggerIndex] = i`, so triggerIndex doubles as the
"trigger state" ordering).

**Transition record — 32 B** at `TransitionsOffset + i*32`:
`flags`, `textStrRef` (the player's answer; INVALID unless `IE_DLG_TR_TEXT`),
`journalStrRef` (unless `IE_DLG_TR_JOURNAL`), `triggerIndex`,
`actionIndex`, `dialogResRef`(8 — **external link**), `stateIndex`.

**Trigger/action sections** are `VarOffset{offset,length}` 8-byte arrays
pointing to **plain text, one BCS-style line per trigger/action**
(`"Global(\"foo\",\"GLOBAL\",1)"`…), compiled at load with the _same_
`GenerateTrigger`/`GenerateAction` compilers the BCS interpreter uses.
Zero-length state trigger = no condition (nullptr).

Transition flag bits (`IE_DLG_TR_*`, from `Dialog.h`/`Scriptable.h`
adjacent headers — use `plugins/DLGImporter` + `core/Dialog.h` as the
port's table source): `TR_FINAL`, `TR_TEXT`, `TR_JOURNAL`, `TR_TRIGGER`,
`TR_ACTION`, `TR_UNSOLVED`, `TR_SOLVED`, `TR_IMMEDIATE`, `TR_ADDJOURNAL`;
journal section sub-bits live at `flags >> 16`. Dialog-level flags:
`IE_DLG_IMMEDIATE` and the 3 pause bits (§3).

## 2. Runtime objects

`Dialog{ resRef, Flags, TopLevelCount, Order[], initialStates[] }`,
`DialogState{ strRef, condition, transitions[], transitionsCount, weight }`,
`DialogTransition{ Flags, textStrRef, journalStrRef, condition, actions[],
Dialog, stateIndex }` — `core/Dialog.h:36-70`. Triggers/actions are the
**same compiled objects** as in the BCS interpreter: reuse them.

The structural importer reuses the core binary decoder and compiles state
and transition conditions and actions through the initialized script runtime.
Each state gets its own transition records, even when two states reference
the same transition index. A zero-length state trigger yields no condition.
A zero-length transition trigger at a valid index yields an empty condition.
Out-of-range transition indices give null entries. Version 100 defaults
to flag 1 unless `FORCE_DIALOGPAUSE` is enabled. Version 104 reads the
stored flags (`DLGImporter.cpp:20–92,118–219`).

Statement extraction counts calls before extracting them. Balanced calls
can be adjacent, and a newline resets the count pass if a quote or comment
is open. Extraction strips whitespace even inside quotes, removes a dot
before a comma and tolerates the PST semicolon immediately before CRLF and
`SetGlobal`. A leading comment is skipped by the action-length scan. A
comment without a closing call can consume the remaining text and leave
empty statements. Invalid statements are logged and omitted from the
compiled condition or action list (`DLGImporter.cpp:131–144,193–356`).

`FindFirstState` scans the trigger order array. `FindRandomState` draws
a starting index and scans in state file order, wrapping once. Both require
a condition. An empty compiled condition evaluates true, while an absent
condition cannot open a dialog (`Dialog.cpp:17–53`,
`GameScript.cpp:2020–2028`).

## 3. Starting a dialog (`BeginDialog` action → `InitDialog`, DialogHandler.cpp:51)

```
BeginDialog(dialogRef | actor.dialog(GD_NORMAL)):
  # spoken-by click: GUI Interact → engine 'StartDialogue' action,
  #   actor's dialog field selected by talkCount bucket (GD_NORMAL/
  #   GD_SPECIFIC/…); DF_TALKCOUNT/DF_INTERACT set beforehand
  load DLG; fail → no-op (game continues)
  SetSpeaker(spk); SetTarget(tgt); remember originalTargetID
  both sides: objects.LastTalker = other
  initialState == -1 → dlg.FindFirstState(target):
      for i in 0..TopLevelCount:
          cond = GetState(Order[i])->condition
          if cond && cond.Evaluate(target): return Order[i]
      return -1                      # NOTE: nullptr condition does NOT
                                     # match as an initial state (as-is in
                                     # GemRB master; BG2 data always gives
                                     # top-level states a trigger) — port
                                     # verbatim, verify in fixture tests
  no state → dialog silently fails (that's why some NPCs say nothing)
  core->ToggleViewsEnabled(false)       # freeze panning
  viewport pan to target at DIALOG_MOVE_SPEED
  flags = DF_IN_DIALOG | (dlg.Flags&7)==0 ? DF_FREEZE_SCRIPTS : 0
      # dialog-level pause bits: bit0 Enemy(), bit1 EscapeArea(),
      # bit2 nothing — and all-zero ⇒ scripts freeze during dialog
  gc.SetDialogueFlags(flags)
```

`DF_FREEZE_SCRIPTS` here is the _same_ ref-counted freeze as pause — a
dialog with no pause bits keeps the world running while the window is
open (BG2's "game continues behind dialog").

The structural script runtime registers the `Dialogue`, `StartDialogue`,
override, interrupt, no-set, player and banter action variants. They resolve
a stored live actor, check sender visibility, and route to the same
`DialogHandler`. The protagonist becomes the speaker when targeted.
For another party target, the swap happens when the original speaker is
not the protagonist. Inanimate speakers always swap
(`Actions.cpp:2045–2053,2199–2239,2310–2334`,
`GSUtils.cpp:1116–1197`).

Distance-checked actions use personal distance, the speaker's base
dialogue range and the PST allowance. Approaching an actor requests the
base operating distance as the final path distance, with cross-area
targets routed through the connecting exit. Inanimate senders wait for
a moving target and approach the use point, talk position or trap launch
as appropriate. Walk requests and exit bookkeeping use injected movement
services (`GSUtils.cpp:1044–1073,1169–1197,1606–1682`).

The action chooses the reference before swapping, using the explicit
string, source, checked target, PLAYER1, or `interdia` as directed by the
opcode. Checked actor references can be refused for hostility or a
noninterruptible current action. A protected target with only a queued
action also refuses the start. IWD2 clears party queues with its
spell-preservation mode. Actors turn where allowed and the listener's
verbal feedback is emitted before opening. Talk and interact counts
are requested before initialization and consumed by the initial choice.
`DialogChoose = -1` is published for that first choice
(`Actor.cpp:4100–4114,6487–6504`, `GSUtils.cpp:1199–1361`).

## 4. Presenting a state (`DialogChoose(choose)`, DialogHandler.cpp:369)

`choose == -1` is the initial entry:
`DialogChooseInitial`: consume `DF_TALKCOUNT` → `target->TalkCount++`
(else `DF_INTERACT` → `InteractCount++`); then (BG2, not IWD2 rules)
`target->Stop()` — the NPC abandons its current action unless `IF_NOINT`.

The sim uses this entry order for player-initiated and scripted talks
that request `BD_TALKCOUNT`. Its initial-state check sees the preceding
count, then the successful open increments the target's count and
clears interruptible orders and movement
(`DialogHandler.cpp:230–255`, `Movable.cpp:943–947`). Redirected states
enter through the transition path (`DialogHandler.cpp:349–412`).
The sim publishes the active session to the browser once the opening
state and its reply slots are ready. This lets a scripted conversation
open the same window as a player-initiated one.

Then:

```
ds = dlg.GetState(si)
display: speaker portrait + state strRef in DIALOG color with
         SPEECH|SOUND flags (the sfx inside the tlk entry plays)
GetDialogOptions:            # DialogHandler.cpp:195
  for x = transitionsCount-1 … 0:          # IE order is REVERSED
      if TR_TRIGGER && condition && !Evaluate(target): skip
      idx++
      if textStrRef == INVALID:            # an "END"/"CONTINUE" node
          dict["DialogOption"] = x
          FINAL → DF_OPENENDWINDOW, break
          else  → DF_OPENCONTINUEWINDOW, break
      else options.push( x → GetString(textStrRef) )
  reverse(options)             # so display order matches file order
  zero options → DF_OPENENDWINDOW (malformed/unimplemented triggers)
GUI: show options; player pick → DialogChoose(x); END/CONTINUE windows
     auto-pick dict["DialogOption"]
```

Both buttons use `GUIWORLD.CloseContinueWindow`, which writes `DialogChoose`
from `DialogOption` (`GUIScripts/GUIWORLD.py:69–103`). End is a final transition,
not a direct `EndDialog` request: its actions still execute. The active boot
bridge now follows this for `closeDialogChoice` as well as `continueDialog`.
The real demo rescue test pins Imoen's final `JoinParty()` action, recruitment
of the same actor and the switch to her joined dialogue.

## 5. Executing a transition (`DialogChooseTransition`, :259)

```
tr = ds->transitions[choose]
journal: if TR_JOURNAL → AddJournalEntry(journalStrRef, section, group)
         section = mapped unsolved|solved bits, group = (flags >> 16) & 255
display player's text (DIALOGPARTY color, ALLOW_ZERO for PST)
target.ImmediateEvent(); target.ProcessActions()    # drain queue first
if tr.actions:
    unless IF_NOINT: target.ReleaseCurrentAction()
    target.AddAction("SetInterrupt(FALSE)")
    unless IWD2/PST or TR_IMMEDIATE: AddAction("BreakInstants()")
    for a in actions: AddAction(a)   # last one gets ACF_REALLOW_SCRIPTS
    target.AddAction("SetInterrupt(TRUE)")
if TR_FINAL:
    if actions: DF_POSTPONE_SCRIPTS   # let the last action finish
    EndDialog(); return
SetCutSceneMode(false)              # dialogs can't spawn cutscenes mid-way
next state = tr.stateIndex
if tr.dialog not empty && != current dialog:      # EXTERNAL LINK
    target.LeftDialog()
    retarget: originalTarget (if its dialog matches) → area
        GetScriptableByDialog → banter actor → (PST) item with dialog
    none → EndDialog
    InitDialog(speaker, newTarget, tr.dialog, si)   # recursion
```

`EndDialog(try_to_break)` honors `DF_UNBREAKABLE` for a break attempt.
It clears the participant IDs and dialogue flags, sends the actor
`LeftDialog` triggers and restores the saved viewport. The final transition
sets `DF_POSTPONE_SCRIPTS` before ending and the native end path then resets
the full flag word to zero. The last queued action still carries
`ACF_REALLOW_SCRIPTS` (`DialogHandler.cpp:131–175,273–299`).

The structural handler resolves participants by ID in the current area.
It emits state, line and reply-option events with string references for
presentation. During option scanning a conditional textless Continue
evaluates its condition again after storing its index. For external links,
the initial-state lookup may run again when returning to the original
target, but the state displayed by the transition is the linked index.
Banter links use `interdia`'s `25FILE` column for ToB and `FILE` elsewhere.
A missing banter row proceeds to the next fallback, and missing transition
records are skipped (`DialogHandler.cpp:73–110,180–228,306–367,451–517`).

## 6. Interlocks with the rest of the engine

- `TalkCount` (ARE stub field → `Actor.TalkCount`) selects the dialog
  variant (`GD_NORMAL`/`GD_SPECIFIC`/`GD_BANTER`/`GD_HOSTILE`/`GD_JOINED`)
  and resets via `ResetTalkCount()` action / `TalkCountReset` timer.
- Hostile action during dialog: per the dialog pause bits → `Enemy()` /
  `EscapeArea()` (handled at the _script_ level — the dialog just records
  the flags; `LastAttacker` checks snap charm, see effects spec).
- `DF_POSTPONE_SCRIPTS` + the scriptable `IF_NOINT`/freeze interaction is
  exactly the interrupt matrix in the BCS spec.
- [Journal state](./journal.md) uses the GAM entry fields and is shared by
  dialogue transitions and journal actions.

## 7. Port mapping

| GemRB                   | grb-js                                                                                                                                                                            |
| ----------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| DLGImporter             | `packages/core/src/formats/dlg.js` — decode to plain objects, **compile triggers/actions in the structural importer** at `packages/engine/src/plugins/DLGImporter/DLGImporter.js` |
| Dialog/State/Transition | `packages/sim/src/dialog.js`                                                                                                                                                      |
| DialogHandler           | `packages/sim/src/dialog-handler.js` — a small state machine, _no DOM_: emits `{stateText, options[]}` events, consumes `choose(n)`                                               |
| TextArea/GUI window     | `apps/web` overlay: portrait, text, option buttons; END/CONTINUE handled by the harness in tests                                                                                  |

The headless test harness drives dialogs exactly like a player:
`start → choose(i) → …` asserting journal/game-state side effects.

## 8. Tests

- DLG golden fixtures: decode `c-jail.dlg`-class demo dialogs — counts +
  first-state resolution; every trigger/action line compiles (CI check,
  same whitelist pattern as BCS).
- FindFirstState: two states, first condition false → second chosen;
  no-condition state skipped (documented quirk).
- Options ordering: 5 transitions → displayed order == file order after
  the double reversal; condition-false transition hidden.
- FINAL + actions: `SetGlobal` action executes, `DF_POSTPONE_SCRIPTS`
  gate respected, scripts resume next tick.
- External link: two actors sharing `dlgref` → original target wins.
- TalkCount increment exactly once per dialog start.
- Freeze accounting: nested dialog inside freeze doesn't underflow the
  freeze counter.

## Reputation reactions (ported round 291)

`getReaction(target, sender, game)` ports `GetReaction` (GSUtils.cpp:69–98):

- base reaction 10 (:71).
- rmodrep modifier (:73–83): `rep = (EA_PC ? game.Reputation : target.IE_REPUTATION)
/ 10 − 1`, clamped to `[0, columns−1]`; `reaction += rmodrep[0][rep]`.
- rmodchr modifier (:85–89): `chr = clamp(IE_CHR − 1, 0, 24)`; `reaction +=
rmodchr[0][chr]`.
- the 3ed racial-enemy penalty (:93, `RULES_3ED && GetRangerLevel`) is dead on BG2.

`getHappiness(sender, reputation, game)` ports `GetHappiness` (GSUtils.cpp:100–119):

- alignment = `IE_ALIGNMENT & AL_GE_MASK(3)`; unset → `AL_GE_NEUTRAL(2)` (:107–110).
- reputation clamped `[10,200]` (:112); `happy[reputation/10 − 1][alignment − 1]`
  (:116); no table / no sender → 0.

The rmodrep/rmodchr/happy tables are retail data (absent on the demo) — injected via
`game.rmodRep` / `game.rmodChr` / `game.happy`, read through `reactionCell` (a 2da-like
`queryField(row,col)` object or a plain 2D array). New STAT.REPUTATION=48,
AL_GE_MASK=3 / AL_GE_NEUTRAL=2. 9 pins in reaction.test.js.

## Companion approval — UpdateHappiness (ported round 299)

`updateHappiness(actor, game)` (pcf.js) ports `UpdateHappiness` (Actor.cpp:870–902):

- InParty only; happiness = `GetHappiness(actor, game.Reputation)` (the happy table).
- unchanged → return; else store `actor.happiness` (PCStats.Happiness).
- startup (`!actor.ticks`) → skip feedback.
- verbal constants: −80 unhappy, −160 unhappySerious, −300 breakingPoint, +80 happy.
- at −300 the companion leaves the party unless it is the protagonist (PC(0)); the
  IgnoreReputationBreakingPoint effect (an IWD2 generic, absent from bg2/effects.ids)
  would also exempt it — a follow-up.

Deviations: the HAPPINESS feature is BG2-on (assumed); the verbal constants ride the
`game.onVerbal` host seam and LeaveParty the `game.onLeaveParty` seam (rule 5). 7 pins
in happiness.test.js.
