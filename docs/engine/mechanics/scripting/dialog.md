# Dialogue files, state selection and response execution

[Area activation](../world/area-activation.md) · [Pause](../runtime/pause.md) · [Cutscenes](cutscenes.md) · [Specification](../index.md)

A DLG describes a directed conversation graph. Keep the resource's threat response, the flags on each reply and the live control flags in separate words. A reply can queue actions that outlive the dialogue window.

## 1. DLG V1.0 file format (verified)

```
"DLG V1.0"(8)
dword StatesCount
dword StatesOffset          # 0x34 → version 104 (has Flags);
dword TransitionsCount          # else version 100 (no Flags field)
dword TransitionsOffset
dword StateTriggersOffset
dword StateTriggersCount
dword TransitionTriggersOffset
dword TransitionTriggersCount
dword ActionsOffset
dword ActionsCount
dword Flags                 # present only at version 104
```

### Header selection and pause

Read all integers little-endian. Offsets are absolute from the beginning of this DLG. Compare the eight-byte signature without case sensitivity. The version numbers 100 and 104 are internal to GemRB. Use the state offset at byte 12 to distinguish files with identical signatures (plugins/DLGImporter/DLGImporter.cpp:16–46).

| State offset | Flags source                                                     | Consequence                                                                                                                      |
| ------------ | ---------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------- |
| 0x30         | No field. Synthesize 0 if FORCE_DIALOGPAUSE is set, otherwise 1. | [Profile defaults](../runtime/game-features.md) request freeze for BG1, IWD and HoW. BG2 and the three EE profiles synthesize 1. |
| 0x34         | Read u32 at 0x30.                                                | Use the file value regardless of profile.                                                                                        |
| Other        | GemRB takes the same flag branch as 0x30.                        | Validate actual section bounds separately. The tools disagree outside the two standard layouts.                                  |

NearInfinity reads the word when the state offset exceeds 48 (DlgResource.java:107,304–305). WeiDU uses zero at 48 and reads the word for other offsets (src/dlg.ml:119). Its zero represents the absent file field. Runtime defaults still depend on the profile. IESDP file_formats/ie_formats/dlg_v1.htm:132–142 associates the low three bits with hostility responses and the removal of automatic pause.

[Indexed resource census](../../archive/audits/audit-cutscenes-2026-12-13.md#dialogue-freeze-cross-check) before loose overrides, counted by file layout and exact header word.

| Installation | Short header | Long, 0 | Long, 1 | Long, 2 | Long, 4 |
| ------------ | -----------: | ------: | ------: | ------: | ------: |
| BG2 demo     |         1124 |     903 |     171 |     519 |       4 |
| BG:EE        |            0 |    1258 |       0 |       0 |       0 |
| BG2:EE       |            0 |    2884 |       0 |       0 |       0 |
| IWD:EE       |            0 |     212 |       0 |       0 |       0 |

For example, the BG2 profile synthesizes 1 for a short file, while an explicit long-header zero requests a freeze in the same game. Treating every file in that installation alike changes the behavior of hundreds of conversations.

### State and transition records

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

For state conditions only, trigger index 0xffffffff reads trigger zero. The order array still uses the original unsigned index. Initialize one zero entry per state, assign only when the index is below StatesCount, and let later assignments overwrite earlier ones. An out-of-range condition index after remapping yields no condition. A transition index outside TransitionsCount returns null (DLGImporter.cpp:55–103,147–169).

| Transition mask | Interpretation in GemRB                                                         |
| --------------- | ------------------------------------------------------------------------------- |
| 0x001           | Player text present, otherwise invalidate textStrRef                            |
| 0x002           | Compile transition condition                                                    |
| 0x004           | Compile action list                                                             |
| 0x008           | Final reply                                                                     |
| 0x010           | Journal entry present, otherwise invalidate journalStrRef                       |
| 0x020           | Uncertain interjection semantics in the upstream comment                        |
| 0x040, 0x100    | Unsolved and solved, respectively. Contribute 1 and 2 to the section map index. |
| 0x080           | Add-journal marker. UpdateJournalForTransition still gates on 0x010.            |
| 0x200           | Immediate. Omit the BreakInstants delay for this reply.                         |
| 0x400           | EE clear-actions bit marked unimplemented upstream                              |
| 0x4000          | GemRB quest group extension                                                     |
| 0x00ff0000      | Journal group byte, shifted down by 16                                          |

See core/Dialog.h:17–30, plugins/DLGImporter/DLGImporter.cpp:103–127 and core/DialogHandler.cpp:35–47,273–299. A reply with flags 0x00030250 therefore adds an unsolved entry in group 3 and sets immediate execution. It does not choose whether entering the conversation pauses the game.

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
  flags = DF_IN_DIALOG
  if (dlg.Flags & 7) == 0: flags |= DF_FREEZE_SCRIPTS
      # dialog-level pause bits: bit0 Enemy(), bit1 EscapeArea(),
      # bit2 nothing — and all-zero ⇒ scripts freeze during dialog
  gc.SetDialogueFlags(flags, OR)
```

The [pause bit](../runtime/pause.md) has no reference count. A header value of 0 or 8 sets freeze. A value of 1, 2 or 4 leaves a pre-existing freeze intact and permits an unpaused game to continue. Ending the dialogue resets the entire control flag word (DialogHandler.cpp:114–126,172). The game loop samples freeze at entry and an [area update](../world/area-activation.md) checks it again after area actions. These two observations can differ within one frame.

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

For a successful initial choice, test the entry condition against the old
count before incrementing it. Stop clears the queue as well as current work
and movement under the [cancellation rules](action-queue.md)
(`core/DialogHandler.cpp:230–255`, `core/Scriptable/Movable.cpp:943–947`).
Redirected states enter through the transition path (`core/DialogHandler.cpp:349–412`).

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

Use [insertion and dispatch](action-queue.md#from-response-to-queue) for each AddAction. BreakInstants can defer later instants until queue processing. It releases on dispatch without setting WaitCounter (`core/DialogHandler.cpp:270–300`, `core/GameScript/Actions.cpp:6531–6537`).

```
tr = ds->transitions[choose]
journal: if TR_JOURNAL → AddJournalEntry(journalStrRef, section, group)
         section = mapped unsolved|solved bits, group = (flags >> 16) & 255
display player's text (DIALOGPARTY color, ALLOW_ZERO for PST)
target.ImmediateEvent(); target.ProcessActions()    # one visit, can still block
if tr.actions:
    unless IF_NOINT: target.ReleaseCurrentAction()
    target.AddAction("SetInterrupt(FALSE)")
    unless AREA_OVERRIDE or RULES_3ED or TR_IMMEDIATE: AddAction("BreakInstants()")
    for a in actions: AddAction(a)   # last one gets ACF_REALLOW_SCRIPTS
    target.AddAction("SetInterrupt(TRUE)")
if TR_FINAL:
    if actions: DF_POSTPONE_SCRIPTS   # last flagged action reallows at dispatch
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
- [Journal state](journal.md) uses the GAM entry fields and is shared by
  dialogue transitions and journal actions.

## 7. Replaying a script interruption

Use a fresh active actor on a map, no movement, empty queue, clear IF_NOINT,
zero variables and game time 123. Give the actor a party speaker. Enable
journal sections only, start the dialogue control with DF_TALKCOUNT and
use normal instant lists. Run one [script update](bcs-interpreter.md) with
two blocks, one response per block of weight 100. Start continuing and done
false. The action names below use source syntax. In a decoded record pack
the context before the name, e.g. `globalphase`.

```text
IF True() THEN RESPONSE #100
  SmallWait(2)
  SetGlobal("phase","GLOBAL",1)
  Continue()
END
IF Global("phase","GLOBAL",1) THEN RESPONSE #100
  SetGlobal("seen","LOCALS",1)
END
```

Open means InitDialog followed by the initial choice. Give the dialogue a
single unconditional state and one final unsolved journal reply with group
23, journal string 44, no immediate bit and one action
`SetGlobal("reply","LOCALS",1)`. Choose means take reply index zero.
Each visit calls ProcessActions once. Disable unrelated AI updates.
Read the variable triple as game phase, target seen, target reply.
A zero includes an absent variable read as zero. The queue lists pending
actions in execution order, separately from current work. P and R write
phase and reply, respectively. Off and On call SetInterrupt with false
and true. B is BreakInstants.

| After  | Current / state | Pending      | Variables | IF_NOINT |
| ------ | --------------- | ------------ | --------- | -------- |
| Update | none            | SmallWait, P | 0 0 0     | clear    |
| Visit  | SmallWait / 2   | P            | 0 0 0     | clear    |
| Open   | none            | empty        | 0 0 0     | clear    |
| Choose | none            | B, R, On     | 0 0 0     | set      |
| Visit  | none            | empty        | 0 0 1     | clear    |

Continue allows the next condition to run while P is pending. The update
returns true with continuing true and done false. Opening interrupts the
wait and discards P. Off runs on insertion into an empty queue. B prevents
R from running on insertion. On the next visit B releases and the same
visit reaches both R and On. At return from Choose the dialogue flags are
already zero and the [journal](journal.md) holds one entry with string 44,
section 1, group 23, time 123, chapter 0 and unknown09 zero.

Two controls isolate the ordering dependencies.

- Remove SmallWait. Both writes execute on insertion. The update returns
  true with continuing false and done true, an empty queue and values
  1 1 0. Opening preserves the values. The last visit gives 1 1 1.
- Open first, then explicitly invoke the update and first visit with the
  wait present. This injects work during dialogue independently of normal
  script freezing. Choose gives the wait one more visit and releases it.
  P survives. Expect no current action, queue P, Off, B, R, On, IF_NOINT
  clear and 0 0 0. The next visit gives 1 0 1. No condition runs again.

The [audit](../../archive/audits/audit-action-queue-2026-12-13.md) records
the harness scope. See `core/GameScript/GameScript.cpp:1885–1927`,
`core/Scriptable/Scriptable.cpp:377–411,494–554` and
`core/DialogHandler.cpp:230–299` for the individual decisions.

## 8. Implementation and test entry points

Follow the [DLG importer](../../../../packages/engine/src/plugins/DLGImporter/DLGImporter.js)
into [state selection](../../../../packages/engine/src/core/Dialog.js),
[session control](../../../../packages/engine/src/core/DialogHandler.js) and
[GUI callbacks](../../../../packages/engine/src/GUIScripts/GUIWORLD.js).
The [handler tests](../../../../packages/engine/test/dialog-handler.test.js)
supply an in-memory area, message controls and participant lookup. For
additional fixtures vary the entry condition, hide alternate options,
redirect to a shared dialog reference and repeat a final transition with
and without TR_IMMEDIATE. Check the original transition indexes after
filtering and the participant IDs after a redirect.

## Reputation reactions

GemRB `core/GameScript/Triggers.cpp:40–90` resolves the object parameter
to an actor. A missing or non-actor target fails even a comparison with
zero. Reaction, ReactionGT and ReactionLT compare the result with integer
parameter zero using equality, strict greater and strict less respectively.
Only success calls SetLastTrigger on the sender with trigger_reaction and
the target ID for all three variants.

Compute the signed score from `core/GameScript/GSUtils.cpp:69–98`.
Start at 10. Each missing table contributes zero independently.
Use zero-based data cells in the [2DA reader](../resources/2da-format.md).

1. If target EA equals EA_PC, read game reputation. Otherwise read the
   target's reputation stat. Divide by ten with integer truncation,
   subtract one, then clamp to the available RMODREP columns. Add the
   signed cell in row zero of that column.
2. Add RMODCHR row zero at column max(0, target charisma − 1) for ordinary
   positive charisma. The source passes `Clamp(0, CHR - 1, 24)` with zero
   as the value. The helper computes max(lower, min(value, upper))
   (`includes/globals.h:263–267`). Charisma 26 therefore asks for
   column 25, outside a 25-column table. Use the table fallback here.
3. With RULES_3ED, an actor sender and a target with ranger levels,
   subtract the target's racial enemy bonus against the sender.

Example with BG2:EE archive tables, EA_PC, reputation 10 and charisma 25
gives 10 − 7 + 14 = 17. With charisma 26 and default zero it gives 3.
ReactionGT(16) succeeds only in the first case.

## Companion approval

GetHappiness returns zero for a non-actor or missing HAPPY. Take the
sender's alignment AND 3 and replace zero with 2. Subtract one for the
column (good, neutral, evil). Clamp reputation to 10 through 200, truncate
division by ten and subtract one for the row. Read a signed 16-bit cell.
The Happiness, HappinessGT and HappinessLT triggers use the game reputation
and compare this fresh lookup with integer parameter zero. BreakingPoint
tests strictly below −300 (`core/GameScript/GSUtils.cpp:100–119`,
`includes/ie_stats.h:66–68`, `core/GameScript/Triggers.cpp:34–38,91–108`).

UpdateHappiness (`core/Scriptable/Actor.cpp:870–902,930,1447`) requires
party membership, the [Happiness feature](../runtime/game-features.md)
and PCStats. Return if unchanged. Store the new value in PCStats.Happiness
before checking actor Ticks. At zero ticks skip all feedback and departure.
Otherwise queue the verbal constant for an **exact** match.

| New value | Verbal constant | Additional effect                                                                            |
| --------: | --------------- | -------------------------------------------------------------------------------------------- |
|        80 | Happy           | none                                                                                         |
|       −80 | Unhappy         | none                                                                                         |
|      −160 | UnhappySerious  | none                                                                                         |
|      −300 | BreakingPoint   | LeaveParty unless protected by IgnoreReputationBreakingPoint or identical to GetPC(0, false) |
|     other | none            | none                                                                                         |

Thus an unprotected companion changing from zero to −300 after startup
can leave even though BreakingPoint is false. At −301 the trigger is true
and this particular update emits no verbal and performs no departure.
A startup write of −300 followed by the same value also produces no exit.

### Data checks

For each local base KEY, resolve type 0x03F4 through the indexed BIFF.
All four samples have HAPPY 20 × 3, RMODREP 1 × 20 and RMODCHR 1 × 25
with default zero. No same-named loose files were found in their top-level
override folders. These are archive samples, independent of mod load order.

| Sample   | HAPPY good at reputation 10 | HAPPY neutral at 200 | HAPPY evil at 200 | RMODREP first modifier |
| -------- | --------------------------: | -------------------: | ----------------: | ---------------------: |
| BG2 demo |                        −300 |                  −80 |              −300 |                    −20 |
| BG:EE    |                        −301 |                   84 |              −301 |                     −7 |
| BG2:EE   |                        −300 |                    0 |              −300 |                     −7 |
| IWD:EE   |                        −300 |                    0 |              −300 |                     −7 |

IESDP `files/2da/2da_bgee/{happy,rmodchr,rmodrep}.htm` illustrates the
axes with BG2:EE values. Reusing its example for BG:EE changes the
boundary test above. NearInfinity `check/StringUseChecker.java:158`
references RMODREP as resource metadata. No corresponding dispatch rule
was located in WeiDU. The runtime evidence comes from GemRB and the
port's [lookups](../../../../packages/engine/src/core/GameScript/GSUtils.js)
and [actor update](../../../../packages/engine/src/core/Scriptable/Actor.js).
