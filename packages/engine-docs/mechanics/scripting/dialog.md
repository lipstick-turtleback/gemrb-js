# Dialogue files, state selection and response execution

[Selection tests](../../test/scripting/dialog.test.js) · [Transition flags](../../test/scripting/dialog.flags.test.js) · [Windows and teardown](../../test/scripting/dialog.windows.test.js) · [BG2:EE census](../../test/scripting/dialog.bg2ee.test.js) · [Area activation](../world/area-activation.md) · [Pause](../runtime/pause.md) · [Cutscenes](cutscenes.md) · [Specification](../index.md)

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

[Indexed resource census](https://github.com/lipstick-turtleback/gemrb-js/blob/eb7337ec3/docs/engine/archive/audits/audit-cutscenes-2026-12-13.md#dialogue-freeze-cross-check) before loose overrides, counted by file layout and exact header word.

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

For state conditions only, trigger index 0xffffffff reads trigger zero. The order array still uses the original unsigned index. Initialize one zero entry per state, assign only when the index is below StatesCount, and let later assignments overwrite earlier ones. An out-of-range condition index after remapping yields no condition. A transition index outside TransitionsCount returns null (DLGImporter.cpp:68–84,95–99,153–158).

| Transition mask | Interpretation in GemRB                                                                                   | Read at                   |
| --------------- | --------------------------------------------------------------------------------------------------------- | ------------------------- |
| 0x001           | `TR_TEXT`: player text present, otherwise textStrRef is invalidated                                       | DLGImporter.cpp:105       |
| 0x002           | `TR_TRIGGER`: compile the transition condition                                                            | DLGImporter.cpp:118       |
| 0x004           | `TR_ACTION`: compile the action list                                                                      | DLGImporter.cpp:123       |
| 0x008           | `TR_FINAL`: last reply — `EndDialog`, return -1, postponing the transition's scripts if any               | DialogHandler.cpp:305–310 |
| 0x010           | `TR_JOURNAL`: journalStrRef present — the gate on the transition's journal write                          | DialogHandler.cpp:37      |
| 0x040, 0x100    | `UNSOLVED`, `SOLVED`: contribute 1 and 2 to the section-map index                                         | DialogHandler.cpp:40–45   |
| 0x200           | `IMMEDIATE`: skip the `BreakInstants()` that otherwise defers the queued actions to the next cycle (BGEE) | DialogHandler.cpp:294     |
| 0x080           | `ADDJOURNAL` — **defined, never read**: no test site in the C++; the write is gated by 0x010 alone        | Dialog.h:24               |
| 0x4000          | `QUEST_GROUP` — **defined, never read**: a GemRB extension kept for the record, nothing branches on it    | Dialog.h:30               |
| 0x020, 0x400    | **comment-only**: the "interjection" bit and EE's "clear actions" have no macro, so no code can test them | Dialog.h:22,27–28         |
| 0x00ff0000      | not a flag: the journal group byte, read as `ieByte(Flags >> 16)`                                         | DialogHandler.cpp:47      |

Ten macros, eight read. The split matters: a reader who sees `0x080` and `0x4000` in a flag
list will gate on them, and neither has a single test site — the group byte is a shifted
field, not a bit. The two comment-only bits are weaker still: `Dialog.h` records them as a
note and a TODO, so there is nothing to implement a branch against. The
[flag count test](../../test/scripting/dialog.flags.test.js) parses both ends and pins the
eight, the two, and the `>> 16`.

See core/Dialog.h:17–30, plugins/DLGImporter/DLGImporter.cpp:103–127 and core/DialogHandler.cpp:35–47,283–309. A reply with flags 0x00030250 therefore adds an unsolved entry in group 3 and sets immediate execution. It does not choose whether entering the conversation pauses the game.

## 2. Runtime objects

`Dialog{ resRef, Flags, TopLevelCount, Order[], initialStates[] }`,
`DialogState{ strRef, condition, transitions[], transitionsCount, weight }`,
`DialogTransition{ Flags, textStrRef, journalStrRef, condition, actions[],
Dialog, stateIndex }` — `core/Dialog.h:36–66`. Triggers/actions are the
**same compiled objects** as in the BCS interpreter: reuse them.

The structural importer reuses the core binary decoder and compiles state
and transition conditions and actions through the initialized script runtime.
Each state gets its own transition records, even when two states reference
the same transition index. A zero-length state trigger yields no condition.
A zero-length transition trigger at a valid index yields an empty condition.
Out-of-range transition indices give null entries. Version 100 defaults
to flag 1 unless `FORCE_DIALOGPAUSE` is enabled. Version 104 reads the
stored flags (`DLGImporter.cpp:20–49,118–225`).

Statement extraction counts calls before extracting them. Balanced calls
can be adjacent, and a newline resets the count pass if a quote or comment
is open. Extraction strips whitespace even inside quotes, removes a dot
before a comma and tolerates the PST semicolon immediately before CRLF and
`SetGlobal`. A leading comment is skipped by the action-length scan. A
comment without a closing call can consume the remaining text and leave
empty statements. Invalid statements are logged and omitted from the
compiled condition or action list (`DLGImporter.cpp:131–150,199–362`).

### Entry order and random rumours

`FindFirstState` iterates all StatesCount slots of Order, including any repeated indices. Resolve each to a state. Skip a null condition and return the first index whose condition evaluates true against the target. An empty compiled condition succeeds. If the scan runs out, return −1 (Dialog.cpp:24–33, GameScript.cpp:2047–2055).

For indices [2,0,0,0xffffffff], the order array becomes [2,0,0,0]. State 2 overwrites state 1 at slot zero. Slot 2 explicitly selects state 0. Unwritten slots 1 and 3 also resolve to state 0. A condition with side effects can observe three visits to the same state. Sorting the states by index or removing duplicates changes execution.

IESDP dlg_v1.htm:12–28 gives a simplified example starting at state zero and ending with an unconditional fallback. In GemRB a missing condition alone cannot open a conversation. NearInfinity dlg/State.java:83–86 retains the trigger index. WeiDU src/dlg.ml:187–193,260–277 represents nonempty state conditions with weights and sorts for emission. Reconstruct the runtime order from the resulting disk indices.

For a [store rumour](../items/commerce.md), Interface.cpp:3549–3569 loads the DLG, returns an invalid string reference on load failure, obtains the selected PC and refreshes RandomNumValue before invoking FindRandomState. For N = 0 return −1 from the selector without drawing a start index. Otherwise draw once in [0,N−1]. Visit physical states from that index through N−1 and then 0 through start−1. Return the first passing non-null condition or −1. A successful rumour returns that state's text reference. See Dialog.cpp:35–53 and [random draws](../runtime/random-draws.md).

For five physical states with only 0 and 2 passing, starts [0,1,2,3,4] produce [0,2,2,0,0]. For uniformly sampled starts and fixed conditions, the probabilities are 3/5 and 2/5. Each passing state inherits all starts in the gap after the preceding passing state, plus its own start.

### How often these cases occur

[Indexed DLG census](https://github.com/lipstick-turtleback/gemrb-js/blob/eb7337ec3/docs/engine/archive/audits/audit-dialogue-journal-2026-12-13.md) before overrides. Counts describe authored records. A playthrough may never reach them.

| Installation | States | Index 0xffffffff | Transitions | Mixed states | External links | Continue candidates |
| ------------ | -----: | ---------------: | ----------: | -----------: | -------------: | ------------------: |
| BG2 demo     |  35613 |            26010 |       54277 |          112 |          10034 |                4823 |
| BG:EE        |  10468 |             6605 |       16973 |           15 |           2116 |                 910 |
| BG2:EE       |  49235 |            38675 |       83121 |          187 |          19675 |                9816 |
| IWD:EE       |   3667 |             2855 |        8336 |            2 |             35 |                  77 |

A mixed state references at least one visible and one textless reply before trigger evaluation. Treat a missing text flag or invalid text reference as textless. External links count nonfinal records naming another nonempty resource, ignoring case. Continue candidates are textless, nonfinal records with the trigger bit. Only a present, passing condition can lead to two evaluations. The [journal](journal.md#installed-transition-counts) records the separate journal masks.

## 3. Starting a dialog (`BeginDialog` action → `InitDialog`, DialogHandler.cpp:51)

The handler starts with initialState = −1, no participants and no original target. The following steps use core/DialogHandler.h:53–60 and core/DialogHandler.cpp:51–128.

1. Clear the current dialogue pointer. Reject an empty or star reference. Load and parse the requested DLG. On failure log the missing resource and return false. **A broken file is that same failure, not an exception**: `DLGImporter.cpp:18–22` answers version 0 for a bad signature and the handler's `dm->GetDialog()` stays null (`DialogHandler.cpp:63–66`). The port's importer throws `BinaryFormatError` instead, so the loader at the `initDialog` seam catches it, logs and answers null — without that catch the throw escaped the `StartDialog` action before its `releaseCurrentAction()` and left the speaker's blocking dialog action queued (`LANEA-F1`, r2108).
2. Stamp the resource name, remember the previous local actor, store speaker and target, and cache the original target ID if still zero. For an actor target, set reciprocal LastTalker IDs and refresh its circle. Refresh the old actor's circle if present. A missing game control fails at this point.
3. When initialState equals −1, run FindFirstState on the target. Otherwise, when the target ID equals the original target ID, try FindFirstState and fall back to the supplied state if no condition succeeds. For another target use the supplied state directly. Store the result in initialState. A negative result fails before disabling views. Earlier participant writes have already happened.
4. Disable the NOT_DLG views, save the current viewport origin and move toward the target with centering enabled. GemRB's DIALOG_MOVE_SPEED is 75. Its source calls it an arbitrary guess (DialogHandler.cpp:24–25). This value describes the implementation only. **Port deviation (rule 25, DLGVIEW-1):** the camera aims a second time when the message window has grown to its dialog size. Its centre and its lower limit use that window's height (GameControl.cpp:1776–1779 and GameControl.cpp:1809), and upstream reads the height before the window grows. The box then stood over the speaker, wholly so near the map's lower edge.
5. OR DF_IN_DIALOG into the existing control flags. Include DF_FREEZE_SCRIPTS when the low three header flag bits are clear.

The [pause bit](../runtime/pause.md) has no reference count. A header value of 0 or 8 sets freeze. A value of 1, 2 or 4 leaves a pre-existing freeze intact and permits an unpaused game to continue. The freeze decision is the OR at DialogHandler.cpp:117–126. Ending the dialogue resets the entire control flag word (:172). The game loop samples freeze at entry and an [area update](../world/area-activation.md) checks it again after area actions. These two observations can differ within one frame.

### Which action opens which file?

Resolve the stored living target first. The source starts as the sender except for BD_OWN, which uses the target. Require a visible source, a target actor and a living actor source when the source is an actor. A target protagonist takes the speaker role. For another party target, swap if the original speaker is not the protagonist. An inanimate source always requests a swap. Compute this decision before resource selection and apply the actual exchange afterward.

| Action                         | Resource before exchange                | Check distance | Request interruption | Counter on initial choice |
| ------------------------------ | --------------------------------------- | -------------- | -------------------- | ------------------------- |
| Dialogue                       | Source                                  | Yes            | No                   | Talk                      |
| DialogueForceInterrupt         | Source                                  | No             | Yes                  | Talk                      |
| StartDialogueNoSet             | Source                                  | No             | No                   | Talk                      |
| StartDialogueNoSetInterrupt    | Source                                  | No             | Yes                  | Talk                      |
| StartDialogue                  | String 0, also store as source default  | No             | No                   | Talk                      |
| StartDialogueInterrupt         | String 0, also store as source default  | No             | Yes                  | Talk                      |
| StartDialogueOverride          | String 0, preserve default              | No             | No                   | Talk                      |
| StartDialogueOverrideInterrupt | String 0, preserve default              | No             | Yes                  | Talk                      |
| PlayerDialogue                 | PLAYER1, BD_OWN                         | No             | No                   | None                      |
| NIDSpecial1                    | Checked target rule                     | Yes            | Yes                  | Talk                      |
| Interact                       | [INTERDIA](banter.md#interact-dispatch) | No             | No                   | Interact                  |

GemRB GameScript/Actions.cpp:2048–2056,2202–2242,2313–2337 and the [port registrations](../../../engine/src/core/GameScript/DialogLinks.js) supply the flags. Override forms also set BD_ITEM when integer argument 2 is nonzero. No additional item branch appears in this BeginDialog body. DialogueInterrupt without Start or Force is a different operation. It changes MC_NO_TALK on the sender (Actions.cpp:6733–6744).

1. For a distance-checked actor, compare personal distance to MAX_OPERATING_DISTANCE + base IE_DIALOGRANGE, adding 160 with PST_STATE_FLAGS. The operating distance begins at 40 and becomes 120 with AREA_OVERRIDE. A different area or distance strictly above the limit requests MoveNearerTo with the operating distance as the final distance. Return for a later attempt. For inanimate sources wait while the target moves and resolve the appropriate use point, talk position or trap launch point (GameScript.cpp:55–57,1743–1745, GSUtils.cpp:1070–1099,1195–1223,1636–1716).
2. Require GameControl. If a conversation exists and interruption is requested, attempt EndDialog(true). Refuse if still in dialogue. Clear cutscene mode before selecting the resource.
3. For Source use the actor's normal reference on a swap or request GD_FEEDBACK otherwise. An inanimate source uses its stored dialogue. For Checked target use the source's normal reference on a swap or self-target, otherwise request the target's GD_FEEDBACK. The Source route ignores a quoted resource operand.
4. For distinct participants reject a pre-swap target with IF_NOINT, no current action and a queued next action. Apply a requested swap. Without a swap or interruption, a current or next target action also refuses a distinct pair. IWD2 clears each party member's queue in spell-preserving mode. See [cancellation](action-queue.md).
5. Face distinct participants toward each other when mobile, awake and allowed to turn. A party member turning here adopts the ready stance. For an eligible listener outside cutscene mode, temporarily set DF_IN_DIALOG around its greeting to suppress spatial treatment, then clear it. Request the counter flag, write DialogChoose = −1 and initialize the conversation. On failure report NothingToSay unless BD_NOEMPTY applies. Release the sender's current action (GSUtils.cpp:1225–1387).

### Greeting slots

Actor::DialogInterrupt first rejects MC_NO_TALK. A hostile listener at or above EA_EVILCUTOFF requests Hostile slot 61. Otherwise, when TalkCount is nonzero and Dialog slot 62 is valid, request that slot. Fall back to InitialMeet slot 0. The source marks this ordering as uncertain for retail parity (Scriptable/Actor.cpp:4138–4152, Scriptable/Actor.h:381–419). Follow the [verbal playback rules](banter.md#verbal-selection-and-playback). The JS action path emits a verbal event carrying the chosen kind.

In [CRE V1.0](../resources/cre-v1.md) inspect the little-endian u32 at 0xa4 + 4 × slot (CREImporter.cpp:1342–1344). The indexed DUECLA01 greeting in slot 0 is string 4934 in the BG2 demo and 4939 in BG2:EE. Slots 61 and 62 are unset in both. IGOLEM01 and IMOEN10 have 0xffffffff in all three positions in both installations. The same resource name therefore cannot serve as a cross-edition string index.

The 100 references occupy [0xa4, 0x234). IESDP cre_v1.htm:726–730 and files/ids/bg2/sndslot.htm supply the range and names. NearInfinity CreResource.java:1189–1193,1777–1784 first advances eight bytes and then adds 156, giving 164 decimal. WeiDU src/tph/include/fj_cre_validity.tpa:114–115 walks the same positions in its Tutu reindex branch. These readers establish the field layout. The greeting choice above follows GemRB.

## 4. Presenting a state (`DialogChoose(choose)`, DialogHandler.cpp:391)

`choose == -1` is the initial entry:
`DialogChooseInitial`: consume `DF_TALKCOUNT` → `target->TalkCount++`
(else `DF_INTERACT` → `InteractCount++`); then (BG2, not IWD2 rules)
`target->Stop()` — the NPC abandons its current action unless `IF_NOINT`.

For a successful initial choice, test the entry condition against the old
count before incrementing it. Stop clears the queue as well as current work
and movement under the [cancellation rules](action-queue.md)
(`core/DialogHandler.cpp:239–266`, `core/Scriptable/Movable.cpp:928–932`).
Redirected states enter through the transition path (`core/DialogHandler.cpp:316–377`).

### Build the reply list

For a missing message area, speaker or target, GemRB ends dialogue and returns false. **Port deviation (DLG50-1, kept):** the JS port permits a headless session until it has seen a message area, and losing it later aborts the conversation as upstream does. The live host always has `MsgSys` by the time a dialogue starts, so there the oracle's abort is the only path. The headless arm serves the 14 dialogue tests and tools that run with no GUI (measured 2026-12-19: making the abort unconditional turns exactly those 14 red), and it logs a warning on every headless choose. A non-initial choice outside the current state's transition range returns false without dispatch. An unavailable destination state ends the dialogue (DialogHandler.cpp:391–440).

Display the target's portrait when the target is an actor. Print the state string using DIALOG color and SOUND and SPEECH flags. Then apply DialogHandler.cpp:203–237,442–470. Index x is **local to the state's transition slice**. The disk record is firstTransitionIndex + x.

```text
accepted = 0
options = []
for x from transitionsCount - 1 down to 0:
    t = transitions[x]
    if hasTriggerBit(t) and t.condition exists and not evaluate(t.condition, target):
        continue
    accepted += 1
    if t.textStrRef != INVALID:
        append (x, resolve(t.textStrRef)) to options
        continue
    dictionary.DialogOption = x
    if t.final:
        request End (OR DF_OPENENDWINDOW, DialogHandler.cpp:220)
        break
    if hasTriggerBit(t) and t.condition exists and not evaluate(t.condition, target):
        continue
    request Continue (OR DF_OPENCONTINUEWINDOW, :227)
    break
reverse(options)
install options with their original x values
if accepted == 0:
    log warning (:465) and request End (:466)
```

Upstream dereferences every `transitions[x]`, because the DLG importer fills each slot. The port skips a missing record with a logged ERROR. A player choice outside `transitionsCount` returns false (`DialogHandler.cpp:428`), and the port logs that too (DLG50-3, r2185). A DLG that fails to decode takes `InitDialog`'s "Cannot start dialog" arm, as a null `GetDialog()` does upstream (`DialogHandler.cpp:59–66`); the decoder's error never reaches the action processor (DLG50-2).

The window bits are a request, not a window: the presentation pass only ORs them into the dialogue flags. `Interface::HandleGUIBehaviour` reads the flag word once at entry and afterwards opens `GUIWORLD.OpenContinueMessageWindow` or `GUIWORLD.OpenEndMessageWindow`, clearing both bits. A choose that ends the dialogue is therefore decided by the flags the entry sample saw, not by the state the choose reaches. `GUIWORLD.CloseContinueWindow` stores the selected index in `DialogChoose` and `HandleGUIBehaviour` passes that value to `DialogChoose`, so the continue window re-enters through the same dictionary slot as a reply selection (`core/Interface.cpp:1924–1959`, `GUIScripts/GUIWORLD.py:69–71`). The [window test](../../test/scripting/dialog.windows.test.js) pins that producer and consumer pair.

A missing transition record is distinct from a missing condition. The port skips null records during presentation. The native loop dereferences each record directly and supplies no defined recovery for such malformed input. A missing condition on a present transition passes the filter, even with its trigger bit set.

| File order, indices starting at zero      | Outcome                                                                                              |
| ----------------------------------------- | ---------------------------------------------------------------------------------------------------- |
| Text, Continue passing twice, text, text  | Collect 3 then 2, store DialogOption = 1, request Continue and show replies 2 then 3. Never visit 0. |
| One textless final passing its first test | Store 0 and request End. No second evaluation. Dispatching it can still write the journal.           |
| One Continue passing then failing         | Store 0, accepted remains 1, no visible options, no window requested by this pass.                   |
| Every condition fails on first evaluation | No dictionary assignment, accepted = 0, request End as a fallback.                                   |

#### Replies already picked, and the dimming option

Each reply that is displayed is remembered against its dialog's resource name when the player picks it (`spokenChoices[dlg->resRef].insert(tr->textStrRef)`, `DialogHandler.cpp:275`), and the next time the same dialog offers that text the option is tinted instead of plain white (`DialogOptionTint`, `:195–202`, installed through `TextArea::SetSelectOptions`, `:458`). The tint is the `colors.2da` row `TA_LB_SPOKEN` (`DisplayMessage.h:57–58`, index 27 — after `EMPTYCONTAINER`), a multiplier, so hover and selected colours still read. Everything is gated by `GUIEnhancements & GE_DIM_SPOKEN_CHOICES` (128, `GUIDefines.py:332`, read at `DialogHandler.cpp:382–389`), which the GemRB options page offers as its eighth row, "Dim dialog replies already picked" (`GUIOPTExtra.py:311,358`); the default mask is 23, so the dimming is off until a player turns it on. The memory lasts as long as the session, keyed by resource, and is bounded by the dialogs visited.

Selecting a displayed reply passes x directly. The transition dispatcher does not rerun the presentation filter. A front end that renumbers after filtering can dispatch an unrelated action.

Both buttons use `GUIWORLD.CloseContinueWindow`, which writes `DialogChoose`
from `DialogOption` (`GUIScripts/GUIWORLD.py:69–105`). End is a final transition,
not a direct `EndDialog` request: its actions still execute. The active boot
bridge now follows this for `closeDialogChoice` as well as `continueDialog`.
The real demo rescue test pins Imoen's final `JoinParty()` action, recruitment
of the same actor and the switch to her joined dialogue.

## 5. Executing a transition (`DialogChooseTransition`, `DialogHandler.cpp:268`)

Use [insertion and dispatch](action-queue.md#from-response-to-queue) for each AddAction. BreakInstants can defer later instants until queue processing. It releases on dispatch without setting WaitCounter (`core/DialogHandler.cpp:280–310`, `core/GameScript/Actions.cpp:6559–6565`).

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

`EndDialog(try_to_break)` honors `DF_UNBREAKABLE` for a break attempt
(`DialogHandler.cpp:137–139`). Nothing in GemRB sets that bit; the source
carries a FIXME saying so, which makes the refusal unreachable outside a
debugger.
It clears the participant IDs and dialogue flags, sends `WasInDialog` to the
speaker and to the target, and restores the saved viewport. `WasInDialog` is
the only script trigger a conversation emits. A state carries one condition
and no entry trigger exists, so a script learns about a conversation only
when it has left one, including the redirect at `DialogHandler.cpp:324`. The
trigger is registered for every game (`core/GameScript/GameScript.cpp:480`,
matched at `core/GameScript/Triggers.cpp:853–855`) but its id `0xa5` is a PST
id (`Scriptable/Scriptable.h:178`), so only PST scripts can name it
(`DialogHandler.cpp:131–175`, `Scriptable/Scriptable.cpp:580–583`). The final transition
sets `DF_POSTPONE_SCRIPTS` before ending and the native end path then resets
the full flag word to zero. The last queued action still carries
`ACF_REALLOW_SCRIPTS` (`DialogHandler.cpp:283–309`).

### External link trace

Suppose dialogue A links to state 1 in B. The original actor now advertises B. State 0 in B passes an opening condition while state 1 has no opening condition. Reinitialization selects 0 as initialState. DialogChooseTransition still returns the authored link index 1. The caller displays B[1] and never increments TalkCount a second time (DialogHandler.cpp:95–109,314–376,419–440). The [executable trace](../../test/scripting/dialog.test.js) asserts the selected and displayed indices separately.

Resolve an original actor by ID in the current area and check its normal dialogue first. If that fails, use the area's scriptable lookup by dialogue. Next search INTERDIA column 25FILE in ToB or FILE otherwise, using the matching row name as an actor script name. With AREA_OVERRIDE a final lookup can resolve an item. A missing target or failed reinitialization calls EndDialog and returns −1 (DialogHandler.cpp:180–193,357–375). EndDialog clears originalTargetID but leaves initialState untouched. Preserve the distinction when reusing the handler.

## 6. Interlocks with the rest of the engine

- Actor::GetDialog with GD_NORMAL returns the stored reference. A nonzero check rejects modified allegiance at or above EA_EVILCUTOFF and rejects IF_NOINT together with a current action. A busy check stronger than GD_CHECK also sets TARGET to the short name and displays TargetBusy (Scriptable/Actor.cpp:6527–6544).
- NumTimesTalkedTo resolves its object, falls back to the sender on failed resolution, requires an actor and compares its unsigned TalkCount. The GT and LT variants use the corresponding comparison. SetNumTimesTalkedTo writes the first integer argument to an actor sender (GameScript/Triggers.cpp:1359–1399, GameScript/Actions.cpp:3664–3671). This lets the same DLG offer different opening states.
- The [header flags](#header-selection-and-pause) describe hostile responses in IESDP. The observed InitDialog branch consumes the low bits for pause. That branch alone supplies no evidence that a hostility action was dispatched.
- Follow the [action queue](action-queue.md) for IF_NOINT and cancellation, [area activation](../world/area-activation.md) for freeze, and [journal](journal.md) for writes before action dispatch.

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

The [audit](https://github.com/lipstick-turtleback/gemrb-js/blob/eb7337ec3/docs/engine/archive/audits/audit-action-queue-2026-12-13.md) records
the harness scope. See `core/GameScript/GameScript.cpp:1893–1935`,
`core/Scriptable/Scriptable.cpp:380–414,497–557` and
`core/DialogHandler.cpp:239–377` for the individual decisions.

## 8. Implementation and test entry points

Follow the [DLG importer](../../../formats/src/plugins/DLGImporter/DLGImporter.js)
into [state selection](../../../formats/src/core/Dialog.js),
[session control](../../../engine/src/core/DialogHandler.js) and
[GUI callbacks](../../../engine/src/GUIScripts/GUIWORLD.js).
The [handler tests](../../../engine/test/dialog-handler.test.js)
supply an in-memory area, message controls and participant lookup. For
additional fixtures vary the entry condition, hide alternate options,
redirect to a shared dialog reference and repeat a final transition with
and without TR_IMMEDIATE. Check the original transition indexes after
filtering and the participant IDs after a redirect.

## Reputation reactions

GemRB `core/GameScript/Triggers.cpp:40–89` resolves the object parameter
to an actor. A missing or non-actor target fails even a comparison with
zero. Reaction, ReactionGT and ReactionLT compare the result with integer
parameter zero using equality, strict greater and strict less respectively.
Only success calls SetLastTrigger on the sender with trigger_reaction and
the target ID for all three variants.

Compute the signed score from `core/GameScript/GSUtils.cpp:67–96`.
Start at 10. Each missing table contributes zero independently.
Use zero-based data cells in the [2DA reader](../resources/2da-format.md).

1. If target EA equals EA_PC, read game reputation. Otherwise read the
   target's reputation stat. Divide by ten with integer truncation,
   subtract one, then clamp to the available RMODREP columns. Add the
   signed cell in row zero of that column.
2. Add RMODCHR row zero at column max(0, target charisma − 1) for ordinary
   positive charisma. The source passes `Clamp(0, CHR - 1, 24)` with zero
   as the value. The helper computes max(lower, min(value, upper))
   (`includes/globals.h:263–266`). Charisma 26 therefore asks for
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
tests strictly below −300 (`core/GameScript/GSUtils.cpp:98–117`,
`includes/ie_stats.h:66–68`, `core/GameScript/Triggers.cpp:34–38,91–107`).

UpdateHappiness (`core/Scriptable/Actor.cpp:872–904,932,1450`) requires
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
port's [lookups](../../../engine/src/core/GameScript/GSUtils.js)
and [actor update](../../../engine/src/core/Scriptable/Actor.js).

## One home for the continue law, and the function the block belongs to (r2116)

`CloseContinueWindow` is one line — `SetVar("DialogChoose", GetVar("DialogOption"))`
(`GUIWORLD.py:69–72`) — and the port had three copies of it: the ported GUI script and two `boot.js`
seams (`continueDialog`, `closeDialogChoice`). They agreed, including the missing-key case
(`Py_NoneAsInt` = −12345, which `DialogHandler.cpp:428` refuses), but three homes for one line is how
two of them drift apart; both seams now call the ported function (`DLG26-3`).

The dialog-start block in `GUIWORLD.js` named `DialogHandler::BeginDialog`, which does not exist —
the block is `DialogHandler::InitDialog` (`DialogHandler.cpp:112–127`, the
`ToggleViewsEnabled(false, "NOT_DLG")` at `:112` and the `DF_IN_DIALOG|DF_FREEZE_SCRIPTS` write at
`:117–126`), and `BeginDialog` is the free function in `GSUtils.cpp:1135` (`DLG26-1`). A second span
started on a blank line (`:421`, the code is `:422–433`, `DLG26-2`).

The lane's measurement is the useful part: **2,014,106 assertions, 0 mismatches** — 20,838 synthetic
over 15 families (reply-list shapes, the `Order` walk over all 256 tuples, `DialogChoose` with
`-1/-2/-12345/0/N/past-end`, the end bookkeeping, the journal flag/group matrix, the pump's 48
scenarios, the second-actor-mid-dialog arms, the reply action queue's `IF_NOINT` suppression, the
external link resolution, and INTERACT.2DA's 2,800 cells × every roll outcome) plus **every DLG in all
four installs** (5,208 DLGs, 79,571 states, 154,823 transitions, three answer modes) and a whole-game
soak of 2,884 dialogs with 0 dialog-attributable errors.

Premises retired: there is no `GUIScripts/GUIDLG.py` (the dialog window is `GUIWORLD.py:20–105`);
INTERACT.2DA is a talker×target grid of one-character codes, not a level-and-reaction band table; the
dialog writes `objects.LastTalker` and never `LastHitter`; there is no `num_replies` (the count is
`DialogState::transitionsCount`) and no dialog `ST_*` states.
