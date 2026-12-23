# Linking script names to runtime handlers

[Specification](../index.md) · [BCS reader](bcs-interpreter.md) · [IDS reader](../resources/ids-symbols.md) · [Game profiles](../runtime/game-profiles.md) · [Executable table checks](../../../tests/scripting/registrations.tables.test.js) · [Executable linker checks](../../../tests/scripting/registrations.test.js) · [Coverage census](../../../tests/scripting/registrations.census.test.js)

A script author writes a name. The compiler selects an IDS prototype and emits a number. The runtime uses the current profile’s linked table to turn that number into a function and metadata. One number may have several spellings. One implementation can serve several numbers with different flags. A compatible engine needs both the ordered symbol stream and the dispatch table.

## Registration index

| Source registry                                                 | Names | Non-null rows | Distinct named implementations | Numeric slots           |
| --------------------------------------------------------------- | ----: | ------------: | -----------------------------: | ----------------------- |
| [Actions](registrations/actions.md)                             |   629 |           624 |                            509 | 0–499                   |
| [Triggers](registrations/triggers.md)                           |   426 |           421 |                            376 | 0–299 after masking     |
| [Object filters](registrations/objects.md)                      |   139 |           139 |                            132 | 0–255                   |
| [Identifier fields](registrations/objects.md#identifier-fields) |    14 |            14 |                             12 | Selected by layout name |

Each index starts from GemRB `core/GameScript/GameScript.cpp:56–484,487–1120,1123–1264,1266–1282`. It locates the declaration and function body, including alternate names, unused handlers and null entries. Use [action flags](action-queue.md#opcode-and-instance-flags), [event handling](events.md) and [object selection](object-selectors.md) for the behavior around those functions. A definition line is a way to find the code for an individual instruction. Many bodies still require their own behavioral specifications.

**Example.** Find Wait in [actions W](registrations/actions.md#w). Its declaration links to the Wait implementation with static flags 0004. In all four sampled archives the opcode is 63. The installed EE sleep table contributes 0800, so a sleeping sender reaches the EE handler in this configuration. The demo’s base flag stays 0004. Looking up the number alone loses the difference.

## Building the tables

GemRB `core/GameScript/GameScript.h:252–256,292–313,337–339`, `core/GameScript/GameScript.cpp:1285–1311,1341–1553,1555–1664,1666–1734,1736–1801`. The inputs are the effective ACTION, TRIGGER and OBJECT symbol tables and SCRIPT.2DA. Missing required inputs stop initialization. Start with empty handler arrays and zero metadata. Build the ordinary and dialogue object layouts as specified in the [BCS reader](bcs-interpreter.md#opcode-table-initialization).

1. Compare only the part of the IDS symbol before its first opening parenthesis. With no parenthesis, use the whole name. For a nonempty symbol, take the first source registration whose name starts with that token, case-insensitively. A shorter token can select a longer name. Registration order matters. Identifier predicates instead require full equality. Keep the name and argument list for later compilation and diagnostics.
2. Walk TRIGGER and ACTION rows forward. For a trigger, keep bit 0x4000 as TF_CONDITION = 1 and use the low 14 bits as the array index. Actions keep the entire number. For OBJECT, use the number directly and walk **backwards**. Reject indexes at or above the family limit with an error. For negative action or object indexes the [port](../../../../packages/engine/src/core/GameScript/ScriptTables.js) also rejects the index. The C++ upper-bound check alone gives no safe rule for indexing a negative slot.
3. An occupied slot wins. If the matching registration has a different function, report the collision. An alternative spelling of the same function cannot add flags here. If no name matches, remember the row for a later diagnostic and leave the slot free. A registration with a null pointer also leaves the slot available. On a match, store the function and static flags. For a prototype containing the lowercase substring o: after IDS normalization add AF_HAS_OBJECT = 0x8000 or TF_HAS_OBJECT = 0x10. Object filter slots have no parallel opcode flags.
4. Retry missing-name diagnostics after the scan. A formerly unknown spelling may share its number with a linked spelling. Identify that synonym without replacing the winner. Log unresolved slots. Upstream calls two rows at one value a collision only when their _functions_ differ (`GameScript.cpp:1460–1465`); the port's handlers are closures, so a pair that shares one upstream function must share one handler instance through `actionAliases` in [`ScriptTables.js`](../../../../packages/engine/src/core/GameScript/ScriptTables.js), or it warns falsely. PST:EE's ChangeFaction/SetFaction, ChangeTeam/SetTeam, RunAwayFrom/RunAwayFromEx and ReallyForceSpell/ReallyForceSpellLevel needed that, and its NearSavedLocationPST and StartCutScenePST are bound as port extensions ([audit](https://github.com/lipstick-turtleback/gemrb-js/blob/eb7337ec3/docs/engine/archive/audits/audit-pstee-actions-triggers-2026-12-14.md), PSTEE-5). PST:EE's own actions with no GemRB handler are port deviations under rule 25, each built from its IESDP page out of the nearest GemRB mechanism ([audit](https://github.com/lipstick-turtleback/gemrb-js/blob/eb7337ec3/docs/engine/archive/audits/audit-pstee-only-actions-2026-12-14.md), PSTEE-16): SetPortalCursor sets or clears `PORTAL_CURSOR`/`PORTAL_TRAVEL` like classic ActivatePortalCursor and EnablePortalTravel; RandomFace is Face's random branch; RunToSavedPlace is an alias of RunToSavedLocation; RandomRunContinuous and RunToObjectFollow are the running forms of RandomWalkContinuous and FollowCreature; DestroyItemObject applies DestroyPartyItem's All rule to one target; the PartyScriptsActive trigger reads the party-AI toggle `CS_PARTY_AI`; SetRenderable sets a draw-only actor flag that hides the animation and circle but leaves the creature targetable. ShowFirstTimeHelp only logs, and FollowPath stays unbound (PSTEE-17). The runtime has separate [unknown action handling](action-queue.md#direct-dispatch) and [unknown trigger handling](bcs-interpreter.md#3-per-tick-evaluation).
5. Apply GEMACT and GEMTRIG, if present, after the corresponding base scans. Resolve names in source order using the same numeric transformations. Skip unresolved names. A matching override **replaces** the function and static metadata, then restores the condition and prototype bits as applicable. When the old slot has no function, append the override symbol to the main symbol table. Replacing an occupied slot retains its original name for lookups. AF_FILE_MASK = 0x1FFF is used for collision diagnostics. It does not truncate the assigned flags. For NextTriggerObject(O:Object*) remember the masked ID while the recorded ID is zero, before checking for an executable function. This marker is handled during parsing.
6. Apply action table metadata and [saved-trigger metadata](events.md#lasttrigger-and-saved-trigger-metadata) after linking. For each metadata file visit rows in reverse, reject high IDs, skip unbound handlers with a warning and OR the new bits into valid slots. For actions, if DLGINST exists both DLGINST and SCRINST are required. Otherwise require INSTANT and apply both instant bits. ACTSLEEP and CHASE are optional. An absent optional file leaves prior flags alone. Missing required files are fatal.

The [JavaScript linker](../../../../packages/engine/src/core/GameScript/ScriptTables.js) prefers an exact name before scanning prefixes to account for its different registration order. In the sampled GemRB declarations no later complete name was shadowed by an earlier longer name. Abbreviations can still depend on source order. The port’s canonical action aliases preserve shared handler identity for collision checks.

### Collision and override fixture

The fixture uses synthetic names, an ordered registry and already normalized input. The test stops before adding metadata. It deliberately omits object layout and diagnostics so that failure points are confined to selection and replacement.

```js
function bind(rows, registry, kind, overrides = []) {
  const result = new Map();
  function apply([raw, prototype], replace) {
    const trigger = kind === "trigger";
    const id = trigger ? raw & 0x3fff : raw;
    const limit = { trigger: 300, action: 500, object: 256 }[kind];
    if (id < 0 || id >= limit || (!replace && result.has(id))) return;
    const name = prototype.split("(")[0].toLowerCase();
    const link = registry.find(([key]) => key.startsWith(name));
    if (!link || !link[1]) return;
    const condition = trigger && raw & 0x4000 ? 1 : 0;
    const object = kind === "object" || !prototype.includes("o:") ? 0 : trigger ? 16 : 32768;
    result.set(id, [link[1], link[2] | condition | object]);
  }
  for (const row of kind === "object" ? [...rows].reverse() : rows) apply(row, false);
  for (const row of overrides) apply(row, true);
  return result;
}
const names = [
  ["walk", "A", 4],
  ["wander", "B", 8],
];
const rows = [
  [9, "missing"],
  [9, "wa"],
  [9, "wander"],
];
if (bind(rows, names, "action").get(9)[0] !== "A") throw Error("first");
if (bind(rows, names, "object").get(9)[0] !== "B") throw Error("reverse");
const t = bind([[0x4009, "walk(o:x)"]], names, "trigger");
if (t.get(9)[1] !== 21) throw Error("prototype");
if (bind(rows, names, "action", [[9, "wander"]]).get(9)[1] !== 8) throw Error("replace");
```

[Table checks](../../../tests/scripting/registrations.tables.test.js) read the four declaration arrays for the counts above and for the no-shadowing claim that makes the exact-name preference safe. [Linker checks](../../../tests/scripting/registrations.test.js) drive the port linker (`initializeIEScript`) on synthetic IDS tables: the prefix rule and the exact-name preference, a shorter token binding a longer registration, first-spelling-wins where a second spelling cannot add its object flag, the unresolved-then-resolved retry and the warning text for a slot that stays empty, the trigger 14-bit mask with the `0x4000` condition and `o:` bits, the 300/500/256 slot ceilings, `AF_FILE_MASK` gating the override message but not the assigned flags, the full-name match for identifier fields, the null registration whose slot stays free and silent, and the GEMTRIG `NextTriggerObject` marker recorded before the function lookup. The per-symbol tables stay with the [action](registrations/actions.md), [trigger](registrations/triggers.md) and [object](registrations/objects.md) checks.

## Coverage and limitations

For each installation, read the indexed resources through [KEY and BIFF](../resources/resource-archives.md) before loose overrides. Decode encrypted streams and expand tabs using the [IDS contract](../resources/ids-symbols.md). Count physical symbol pairs, distinct in-range indexes after masking, then indexes with a non-null function. The following comparison uses the base symbols and metadata only. Exclude GEMACT and GEMTRIG to distinguish archive availability from engine additions. The JavaScript probe uses initializeIEScript with an isolated script layout. No retail engine execution is implied.

| Base data | Action rows / slots / GemRB linked | Trigger rows / slots / GemRB linked | Object rows / slots / GemRB linked |
| --------- | ---------------------------------- | ----------------------------------- | ---------------------------------- |
| BG2 demo  | 323 / 305 / 301                    | 202 / 198 / 198                     | 70 / 70 / 70                       |
| BG:EE     | 451 / 405 / 384                    | 263 / 250 / 244                     | 117 / 115 / 115                    |
| BG2:EE    | 451 / 405 / 384                    | 263 / 250 / 244                     | 117 / 115 / 115                    |
| IWD:EE    | 451 / 405 / 384                    | 263 / 250 / 244                     | 94 / 94 / 94                       |

- All common action and trigger flag words matched the port. Object slot occupancy matched. The port links **385** action slots per EE set: upstream's table plus **one** addition, PlaySoundThroughVoice (471, speech playback through the speaker's voice channel — [ActionLinks](../../../../packages/engine/src/core/GameScript/ActionLinks.js)). DisableAI (390), ContinueGame (406) and WaitForVoiceChannel (470) were silent no-ops until r2126 and are now **unbound**, so the dispatcher's unknown-action arm installs `NoAction` and warns once, exactly as the oracle does for a name its table lacks (`GameScript.cpp:2285–2290`; ledgers PARTY-AI-ACTIONS-2). See IESDP `_data/actions/390-bgee.yml`, `406-bgee.yml`, `470-bgee.yml` and `471-bgee.yml`.
- The six unbound base trigger indexes in each EE sample were 224, 238, 239, 240, 252 and 257. One of them is deliberate: 224 is `NextTriggerObject(O:Object*)`, whose registration binds `NULL` (`GameScript.cpp:305`) and whose number the compiler records separately (`:1592,1604`); in the Enhanced Editions the port records it from `trigger.ids` ([port deviation](bcs-interpreter.md)). Unbound can include inline control records. In the demo the four unbound base action indexes were 37, 303, 304 and 305. A missing registration does not prove a game invokes it.
- Rebuild each alphabetical index by reading the four ordered declaration arrays above, excluding terminators. For each name locate the GameScript member definition in Actions.cpp, Triggers.cpp or Objects.cpp. Count distinct functions by member name within a family. For each successful base binding mark the **winning registration name** for that installation. An alias sharing a handler has its own row. Multiple victories count once per profile.
- For classic comparison, use IESDP `_data/actions/*.yml` entries marked bg1, bg2 or iwd1 with value 1, the hex headings in `scripting/triggers/{bg1,bg2,totl}triggers.htm` and the visible numbered entries in `files/ids/{bg1,bg2,iwd}/object.htm`. Compare case-insensitive names without parameters. Keep multiple numeric matches. The resulting exact matches by family for BG1 / BG2 / IWD are 198 / 361 / 243 action names, 125 / 211 / 160 triggers and 47 / 86 / 47 object filters. These are documentation matches. Unmatched spellings, synonyms, expansion differences and modded tables require the actual game’s IDS. In particular the BG2 demo does not represent the full ToB installation.
- NearInfinity `src/org/infinity/resource/bcs/BcsAction.java:24–31,267` and WeiDU `src/bcs.ml:33–41,1064–1073` establish the object fields and compiler representation. They do not determine runtime handler precedence. The [coverage census](../../../tests/scripting/registrations.census.test.js) re-measures the four rows above from the installed `chitin.key` sets, so a shipped-data change fails a row instead of leaving stale prose. Re-run it when updating GemRB or changing installation resources. Do not equate name coverage with tested gameplay.
