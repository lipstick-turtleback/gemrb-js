# PST:EE — actions and triggers the profile does not bind (PSTEE-5), 2026-12-14

Follow-up to the [first-boot audit](audit-pstee-boot-2026-12-14.md). Rows are in
[`found-issues.md`](../../found-issues.md). Use counts are compiled-script action/trigger lines
over every BCS in PST:EE's KEY, plus text calls in its DLG files.

## The boot's warnings, sorted

| Warning                                                                     | Uses (BCS / DLG) | What it is                                                                           | Verdict                      |
| --------------------------------------------------------------------------- | ---------------- | ------------------------------------------------------------------------------------ | ---------------------------- |
| `changefaction` / `setfaction` collide at action 391                        | 0 / 0            | upstream binds both to `GameScript::SetFaction` (`GameScript.cpp:558,957`)           | port bug, fixed              |
| `changeteam` / `setteam` at 392                                             | 19 / 0           | both `GameScript::SetTeam` (`:564,1003`)                                             | port bug, fixed              |
| `runawayfrom` / `runawayfromex` at 29                                       | 361 / 86         | both `GameScript::RunAwayFrom` (`:916–917`)                                          | port bug, fixed              |
| `reallyforcespell` / `…level` at 181                                        | 44 / 0           | both `GameScript::ReallyForceSpell` (`:875,879`)                                     | port bug, fixed              |
| `nulldialog` / `extraproficiency` at trigger 0x10d                          | —                | `0x010d NullDialog` and `0x410d ExtraProficiency` mask to one id; two real functions | upstream warns too; stays    |
| `nearsavedlocationpst` (trigger 0x4111)                                     | 333 / 0          | `NearSavedLocationPST(I:Range*)` is classic PST's `NearSavedLocation` signature      | bind to `NearSavedLocation`  |
| `startcutscenepst` (action 459)                                             | 2 / 0            | IESDP: "seems to work like StartCutSceneEx" (`_data/actions/459-pstee.yml`)          | bind to `StartCutScene`      |
| `leaveareaname`, `applyspellpointres` (override)                            | —                | GemRB's own `shared/gemact.ids`, unbound upstream                                    | already in `known-issues.md` |
| `randomface` (415)                                                          | 197 / 0          | PST:EE-only; no GemRB handler                                                        | open, PSTEE-16               |
| `setportalcursor` (393)                                                     | 62 / 156         | PST:EE-only; sets a region's portal-cursor value                                     | open, PSTEE-16               |
| `setrenderable` (467)                                                       | 22 / 0           | PST:EE-only; hides a creature's animation, circle and effects                        | open, PSTEE-16               |
| `partyscriptsactive` (trigger 0x40FC)                                       | 22 / 0           | PST:EE-only; IESDP lists it without a description                                    | open, PSTEE-16               |
| `destroyitemobject` (455)                                                   | 0 / 23           | PST:EE-only; removes one or all of an item from a target                             | open, PSTEE-16               |
| `showfirsttimehelp` (468)                                                   | 0 / 1            | PST:EE-only UI hint                                                                  | open, PSTEE-16               |
| `followpath`, `runtoobjectfollow`, `randomruncontinuous`, `runtosavedplace` | 0 / 0            | PST:EE-only                                                                          | unused; open, PSTEE-16       |

## The collisions are the port's

Upstream decides "collision" by comparing function pointers (`actions[i] != poi->Function`,
`GameScript.cpp:1460–1465`). Its table points both names of each pair at one function, so PST:EE's
two rows at one value are silent synonyms. The port builds a closure per name, which is the same
code with a different identity, so the check fires. The port already handles this with
`actionAliases` (`ScriptTables.js`), which makes an EE synonym reuse its classic handler. These four
pairs were missing from it. Behaviour does not change, because first-wins kept an identical
handler; the warnings were false.

## The two synonyms

- **`NearSavedLocationPST(I:Range*)`.** PST:EE's `TRIGGER.IDS` lists both the EE
  `0x40E4 NearSavedLocation(O:Object*,S:Global*,I:Range*)` and this one. GemRB's single handler
  serves both forms: no object means the sender, no string means the saved position, and it keeps
  classic PST's non-isometric range check (`Triggers.cpp:1660–1687`, "EEs extend this to …"). The
  PST:EE name is classic PST's trigger under a new number.
- **`StartCutScenePST(S:CutScene*,I:Value*)`.** IESDP marks it `not_tested`, but says it works like
  `StartCutSceneEx`, which GemRB binds to `StartCutScene` (`GameScript.cpp:1035`, "including pst+EE
  StartCutSceneEx").

## What stays open (PSTEE-16)

Ten PST:EE-only actions and one trigger have no GemRB handler. The ones that matter are
`RandomFace` (197 uses), `SetPortalCursor` (218), `SetRenderable` (22), `PartyScriptsActive` (22)
and `DestroyItemObject` (23). Writing them would mean implementing from IESDP's descriptions alone,
which is rule 25's ground, not rule 11's. That is the owner's call, so they are recorded and not
invented here. Until then each logs once at boot and does nothing.
