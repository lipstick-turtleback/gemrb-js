# Action registrations

[Oracle registration check](../../../test/scripting/registrations/actions.test.js) · [Specification](../../index.md) · [Linking algorithm](../registrations.md) · [Action execution](../action-queue.md)

Find the script spelling in the first column. The next two columns locate the registration in GemRB core/GameScript/GameScript.cpp and the handler definition in core/GameScript/Actions.cpp. Numbers following @ are source lines. A dash in the handler column means a null function pointer. The table is not hand-maintained prose: [the registration check](../../../test/scripting/registrations/actions.test.js) re-parses `GameScript.cpp`'s `actionnames[]`, the handler bodies in `Actions.cpp`, `GameScript.h`'s flag macros and the IESDP action files behind the classic columns, then fails on any renamed, inserted, removed or renumbered action row, on a handler that moved, on a flags cell that is not the static bit expression, and on a classic cell whose IESDP entry carries another number or name. Use these source lines to find the implementation. File opcodes come from IDS.

Classic columns give IESDP numeric matches by name for BG1 TotS, BG2 ToB and IWD TotL. A dash means no exact match in the sampled source. Base lists installations where this specific registration wins at least one linked slot before GemRB overrides. **All** includes the BG2 demo and all three EEs. **EE** covers all three EEs. D = demo, B = BG:EE, S = BG2:EE and I = IWD:EE. A dash there can reflect a different alias, an unbound name or a null entry. See [coverage and limitations](../registrations.md#coverage-and-limitations).

Flags are static hexadecimal AF bits before prototype and IDS additions. See [flag decoding](../action-queue.md#opcode-and-instance-flags) and [linked examples](../action-queue.md#installed-action-metadata).

[A](#a) · [B](#b) · [C](#c) · [D](#d) · [E](#e) · [F](#f) · [G](#g) · [H](#h) · [I](#i) · [J](#j) · [K](#k) · [L](#l) · [M](#m) · [N](#n) · [O](#o) · [P](#p) · [Q](#q) · [R](#r) · [S](#s) · [T](#t) · [U](#u) · [V](#v) · [W](#w) · [X](#x) · [Z](#z)

## A

| Name                     | Link line | Handler @ line                  | Flags | BG1 | BG2 | IWD | Base |
| ------------------------ | --------: | ------------------------------- | ----- | --- | --- | --- | ---- |
| actionoverride           |       492 | NoAction @ 98                   | 0080  | 1   | 1   | 1   | All  |
| activate                 |       493 | Activate @ 2767                 | 0000  | 126 | 126 | 126 | All  |
| activateportalcursor     |       494 | ActivatePortalCursor @ 6670     | 0000  | –   | –   | –   | –    |
| addareaflag              |       495 | AddAreaFlag @ 66                | 0000  | –   | 332 | –   | EE   |
| addareatype              |       496 | AddAreaType @ 86                | 0000  | –   | 330 | –   | EE   |
| addexperienceparty       |       497 | AddExperienceParty @ 2991       | 0000  | 164 | 164 | 164 | All  |
| addexperiencepartycr     |       498 | AddExperiencePartyCR @ 2998     | 0000  | –   | –   | –   | –    |
| addexperiencepartyglobal |       499 | AddExperiencePartyGlobal @ 3003 | 0000  | 165 | 165 | 165 | All  |
| addfamiliar              |       500 | AddFamiliar @ 193               | 0000  | –   | 216 | –   | All  |
| addfeat                  |       501 | AddFeat @ 7005                  | 0000  | –   | –   | –   | –    |
| addglobals               |       502 | AddGlobals @ 3413               | 0000  | –   | 255 | –   | All  |
| addhp                    |       503 | AddHP @ 485                     | 0000  | –   | –   | –   | –    |
| addjournalentry          |       504 | AddJournalEntry @ 3856          | 0000  | 173 | 173 | 173 | All  |
| addkit                   |       505 | AddKit @ 7061                   | 0000  | –   | 274 | –   | All  |
| addmapnote               |       506 | AddMapnote @ 5213               | 0000  | –   | 308 | –   | All  |
| addmapnotecolor          |       507 | AddMapnote @ 5213               | 0000  | –   | –   | –   | –    |
| addpartyexperience       |       508 | AddExperienceParty @ 2991       | 0000  | –   | –   | –   | –    |
| addspecialability        |       509 | AddSpecialAbility @ 5469        | 0000  | –   | 279 | –   | All  |
| addsuperkit              |       510 | AddSuperKit @ 7075              | 0000  | –   | 289 | –   | All  |
| addstoreitem             |       511 | AddStoreItem @ 7844             | 0000  | –   | –   | –   | EE   |
| addwaypoint              |       512 | AddWayPoint @ 1188              | 0004  | 2   | 2   | 2   | All  |
| addworldmapareaflag      |       513 | AddWorldmapAreaFlag @ 5141      | 0000  | –   | –   | –   | EE   |
| addxp2da                 |       514 | AddXP2DA @ 2969                 | 0000  | –   | 327 | –   | EE   |
| addxpobject              |       515 | AddXPObject @ 2947              | 0000  | –   | 259 | –   | All  |
| addxpvar                 |       516 | AddXPVar @ 2974                 | 3000  | –   | –   | 238 | –    |
| addxpworth               |       517 | AddXPWorth @ 2979               | 0000  | –   | –   | –   | EE   |
| addxpworthonce           |       518 | AddXPWorth @ 2979               | 0000  | –   | –   | –   | –    |
| advancetime              |       519 | AdvanceTime @ 5524              | 0000  | –   | –   | –   | EE   |
| allowarearesting         |       520 | SetAreaRestFlag @ 55            | 0000  | –   | –   | –   | –    |
| ally                     |       521 | Ally @ 885                      | 0000  | –   | 242 | –   | All  |
| ambientactivate          |       522 | AmbientActivate @ 2071          | 0000  | –   | 301 | –   | All  |
| ankhegemerge             |       523 | AnkhegEmerge @ 3382             | 0200  | 128 | 128 | 128 | All  |
| ankheghide               |       524 | AnkhegHide @ 3394               | 0200  | 129 | 129 | 129 | All  |
| applydamage              |       525 | ApplyDamage @ 4971              | 0000  | –   | 298 | –   | All  |
| applydamagepercent       |       526 | ApplyDamagePercent @ 4986       | 0000  | –   | 306 | –   | All  |
| applyspell               |       527 | ApplySpell @ 6513               | 4000  | 160 | 160 | 160 | All  |
| applyspellpoint          |       528 | ApplySpellPoint @ 6536          | 0000  | –   | –   | –   | –    |
| attachtransitiontodoor   |       529 | AttachTransitionToDoor @ 6139   | 0000  | –   | 302 | –   | All  |
| attack                   |       530 | Attack @ 5323                   | 0204  | 3   | 3   | 3   | All  |
| attacknosound            |       531 | AttackNoSound @ 5279            | 0204  | 98  | 98  | 98  | All  |
| attackoneround           |       532 | AttackOneRound @ 5225           | 0204  | 105 | 105 | 105 | All  |
| attackreevaluate         |       533 | AttackReevaluate @ 5368         | 0204  | 134 | 134 | –   | All  |

## B

| Name            | Link line | Handler @ line         | Flags | BG1 | BG2 | IWD | Base |
| --------------- | --------: | ---------------------- | ----- | --- | --- | --- | ---- |
| backstab        |       534 | Attack @ 5323          | 0204  | 5   | 5   | 5   | All  |
| banterblockflag |       535 | BanterBlockFlag @ 7729 | 0000  | –   | 300 | –   | All  |
| banterblocktime |       536 | BanterBlockTime @ 7734 | 0000  | –   | 299 | –   | All  |
| bashdoor        |       537 | BashDoor @ 6622        | 0204  | 148 | 148 | 148 | All  |
| battlesong      |       538 | BattleSong @ 6043      | 0200  | –   | 296 | –   | All  |
| berserk         |       539 | Berserk @ 5066         | 0200  | 124 | 124 | 124 | All  |
| bitclear        |       540 | BitClear @ 3546        | 0008  | –   | –   | –   | EE   |
| bitglobal       |       541 | BitGlobal @ 3768       | 0008  | –   | –   | 247 | –    |
| bitset          |       542 | GlobalBOr @ 3506       | 0008  | –   | –   | –   | EE   |
| breakinstants   |       543 | BreakInstants @ 6559   | 0004  | 178 | 178 | 178 | All  |
| buystuff        |       544 | NoAction @ 98          | 0000  | –   | –   | –   | –    |

## C

| Name                                 | Link line | Handler @ line                             | Flags | BG1 | BG2 | IWD | Base |
| ------------------------------------ | --------: | ------------------------------------------ | ----- | --- | --- | --- | ---- |
| calllightning                        |       545 | Kill @ 4037                                | 0000  | 68  | 68  | 68  | All  |
| calm                                 |       546 | Calm @ 5109                                | 0000  | –   | 241 | –   | All  |
| changeaiscript                       |       547 | ChangeAIScript @ 897                       | 0000  | 60  | 60  | 60  | All  |
| changeaitype                         |       548 | ChangeAIType @ 7100                        | 0000  | 152 | 152 | 152 | All  |
| changealignment                      |       549 | ChangeAlignment @ 424                      | 0000  | 159 | 159 | 159 | All  |
| changeallegiance                     |       550 | ChangeEnemyAlly @ 211                      | 0000  | –   | –   | –   | –    |
| changeanimation                      |       551 | ChangeAnimation @ 6151                     | 0000  | 194 | 194 | 194 | All  |
| changeanimationnoeffect              |       552 | ChangeAnimationNoEffect @ 6160             | 0000  | –   | 219 | –   | All  |
| changeclass                          |       553 | ChangeClass @ 253                          | 0000  | 156 | 156 | 156 | All  |
| changecolor                          |       554 | ChangeColor @ 7046                         | 0000  | –   | –   | –   | –    |
| changecurrentscript                  |       555 | ChangeAIScript @ 897                       | 0040  | –   | –   | 252 | –    |
| changedestination                    |       556 | ChangeDestination @ 6716                   | 0000  | –   | –   | –   | –    |
| changedialog                         |       557 | ChangeDialogue @ 2191                      | 0000  | –   | –   | –   | –    |
| changedialogue                       |       558 | ChangeDialogue @ 2191                      | 0000  | –   | –   | –   | –    |
| changegender                         |       559 | ChangeGender @ 410                         | 0000  | 158 | 158 | 158 | All  |
| changegeneral                        |       560 | ChangeGeneral @ 225                        | 0000  | 154 | 154 | 154 | All  |
| changeenemyally                      |       561 | ChangeEnemyAlly @ 211                      | 0000  | 153 | 153 | 153 | All  |
| changefaction                        |       562 | SetFaction @ 438                           | 0000  | –   | –   | –   | –    |
| changerace                           |       563 | ChangeRace @ 239                           | 0000  | 155 | 155 | 155 | All  |
| changespecifics                      |       564 | ChangeSpecifics @ 282                      | 0000  | 157 | 157 | 157 | All  |
| changestat                           |       565 | ChangeStat @ 371                           | 0000  | –   | –   | 242 | EE   |
| changestatglobal                     |       566 | ChangeStatGlobal @ 393                     | 0000  | –   | –   | –   | –    |
| changestoremarkup                    |       567 | ChangeStoreMarkup @ 6436                   | 0000  | –   | –   | –   | EE   |
| changeteam                           |       568 | SetTeam @ 501                              | 0000  | –   | –   | –   | –    |
| changetilestate                      |       569 | ChangeTileState @ 2076                     | 0000  | 172 | 172 | 172 | All  |
| chunkcreature                        |       570 | ChunkCreature @ 7760                       | 0000  | –   | –   | –   | –    |
| clearactions                         |       571 | ClearActions @ 3644                        | 0000  | 133 | 133 | 133 | All  |
| clearallactions                      |       572 | ClearAllActions @ 3621                     | 0000  | 123 | 123 | 123 | All  |
| clearpartyeffects                    |       573 | ClearPartyEffects @ 5602                   | 0000  | –   | –   | 268 | –    |
| clearspriteeffects                   |       574 | ClearSpriteEffects @ 5613                  | 0000  | –   | –   | 270 | –    |
| clicklbuttonobject                   |       575 | ClickLButtonObject @ 7598                  | 0004  | 52  | 52  | 52  | All  |
| clicklbuttonpoint                    |       576 | ClickLButtonPoint @ 7609                   | 0004  | 51  | 51  | 51  | All  |
| clickrbuttonobject                   |       577 | ClickLButtonObject @ 7598                  | 0004  | 54  | 54  | 54  | All  |
| clickrbuttonpoint                    |       578 | ClickLButtonPoint @ 7609                   | 0004  | 53  | 53  | 53  | All  |
| closedoor                            |       579 | CloseDoor @ 2596                           | 0000  | 144 | 144 | 144 | All  |
| containerenable                      |       580 | ContainerEnable @ 2659                     | 0000  | –   | 253 | –   | All  |
| continue                             |       581 | Continue @ 1957                            | 0003  | 36  | 36  | 36  | All  |
| copygroundpilesto                    |       582 | CopyGroundPilesTo @ 5964                   | 0000  | –   | 264 | –   | All  |
| createcreature                       |       583 | CreateCreature @ 757                       | 0000  | 7   | 7   | 7   | All  |
| createcreaturecopypoint              |       584 | CreateCreatureCopyPoint @ 807              | 0000  | –   | 295 | –   | All  |
| createcreaturedoor                   |       585 | CreateCreatureDoor @ 763                   | 0000  | –   | 231 | –   | All  |
| createcreatureatfeet                 |       586 | CreateCreatureAtFeet @ 790                 | 0000  | –   | –   | –   | –    |
| createcreatureatlocation             |       587 | CreateCreatureAtLocation @ 1043            | 0000  | –   | 246 | –   | All  |
| createcreatureimpassable             |       588 | CreateCreatureImpassable @ 779             | 0000  | –   | 228 | –   | All  |
| createcreatureimpassableallowoverlap |       589 | CreateCreatureImpassableAllowOverlap @ 784 | 0000  | –   | 323 | –   | EE   |
| createcreatureobject                 |       590 | CreateCreatureObjectOffset @ 815           | 0000  | –   | 227 | –   | All  |
| createcreatureobjectcopy             |       591 | CreateCreatureObjectCopy @ 801             | 0000  | –   | 250 | –   | All  |
| createcreatureobjectcopyeffect       |       592 | CreateCreatureObjectCopy @ 801             | 0000  | –   | 250 | –   | –    |
| createcreatureobjectdoor             |       593 | CreateCreatureObjectDoor @ 771             | 0000  | –   | 232 | –   | All  |
| createcreatureobjectoffscreen        |       594 | CreateCreatureObjectOffScreen @ 820        | 0000  | –   | 233 | –   | All  |
| createcreatureobjectoffset           |       595 | CreateCreatureObjectOffset @ 815           | 0000  | –   | 252 | –   | All  |
| createcreatureoffscreen              |       596 | CreateCreatureOffScreen @ 795              | 0000  | –   | 238 | –   | All  |
| createitem                           |       597 | CreateItem @ 4223                          | 0000  | 82  | 82  | 82  | All  |
| createitemglobal                     |       598 | CreateItemNumGlobal @ 4275                 | 0000  | –   | 256 | –   | All  |
| createitemnumglobal                  |       599 | CreateItemNumGlobal @ 4275                 | 0000  | –   | 256 | –   | –    |
| createpartygold                      |       600 | CreatePartyGold @ 2882                     | 0000  | –   | –   | –   | –    |
| createvisualeffect                   |       601 | CreateVisualEffect @ 1986                  | 0000  | –   | 272 | –   | All  |
| createvisualeffectobject             |       602 | CreateVisualEffectObject @ 1962            | 0000  | –   | 273 | –   | All  |
| createvisualeffectobjectSticky       |       603 | CreateVisualEffectObjectSticky @ 1972      | 0000  | –   | –   | –   | –    |
| cutsceneid                           |       604 | CutSceneID @ 857                           | 0000  | 127 | 127 | 127 | All  |

## D

| Name                            | Link line | Handler @ line                         | Flags | BG1 | BG2 | IWD | Base |
| ------------------------------- | --------: | -------------------------------------- | ----- | --- | --- | --- | ---- |
| damage                          |       605 | Damage @ 5004                          | 0000  | –   | –   | –   | –    |
| daynight                        |       606 | DayNight @ 5533                        | 0000  | 66  | 66  | 66  | All  |
| deactivate                      |       607 | Deactivate @ 2793                      | 0000  | 125 | 125 | 125 | All  |
| deathmatchpositionarea          |       608 | –                                      | 0000  | –   | 304 | –   | –    |
| deathmatchpositionglobal        |       609 | –                                      | 0000  | –   | 303 | –   | –    |
| deathmatchpositionlocal         |       610 | –                                      | 0000  | –   | 305 | –   | –    |
| debug                           |       611 | Debug @ 3824                           | 0000  | –   | –   | 234 | –    |
| debugoutput                     |       612 | Debug @ 3824                           | 0000  | –   | –   | –   | –    |
| deletejournalentry              |       613 | RemoveJournalEntry @ 3869              | 0000  | –   | –   | 244 | –    |
| demoend                         |       614 | DemoEnd @ 4951                         | 0000  | –   | 309 | –   | All  |
| destroyalldestructableequipment |       615 | DestroyAllDestructableEquipment @ 3933 | 0000  | –   | 280 | –   | All  |
| destroyallequipment             |       616 | DestroyAllEquipment @ 3916             | 0000  | –   | 223 | –   | All  |
| destroyallfragileequipment      |       617 | DestroyAllDestructableEquipment @ 3933 | 0000  | –   | –   | –   | –    |
| destroygold                     |       618 | DestroyGold @ 3948                     | 0000  | –   | 260 | –   | All  |
| destroygroundpiles              |       619 | DestroyGroundPiles @ 7869              | 0000  | –   | –   | –   | EE   |
| destroyitem                     |       620 | DestroyItem @ 3924                     | 1000  | 169 | 169 | 169 | All  |
| destroypartygold                |       621 | DestroyPartyGold @ 2902                | 0000  | –   | –   | –   | –    |
| destroypartyitem                |       622 | DestroyPartyItem @ 3961                | 0000  | –   | –   | –   | –    |
| destroyself                     |       623 | DestroySelf @ 1991                     | 0000  | 111 | 111 | 111 | All  |
| detectsecretdoor                |       624 | DetectSecretDoor @ 2340                | 0000  | 201 | 201 | 201 | All  |
| dialog                          |       625 | Dialogue @ 2048                        | 0024  | 8   | 8   | 8   | –    |
| dialogforceinterrupt            |       626 | DialogueForceInterrupt @ 2053          | 0024  | –   | 265 | –   | –    |
| dialoginterrupt                 |       627 | DialogueInterrupt @ 6733               | 0020  | 179 | 179 | 179 | All  |
| dialogue                        |       628 | Dialogue @ 2048                        | 0024  | 8   | 8   | 8   | All  |
| dialogueforceinterrupt          |       629 | DialogueForceInterrupt @ 2053          | 0024  | –   | 265 | –   | All  |
| dialogueinterrupt               |       630 | DialogueInterrupt @ 6733               | 0020  | –   | 179 | –   | –    |
| disablefogdither                |       631 | DisableFogDither @ 7378                | 0000  | –   | –   | –   | –    |
| disablespritedither             |       632 | DisableSpriteDither @ 7388             | 0000  | –   | –   | –   | –    |
| displaymessage                  |       633 | DisplayMessage @ 1650                  | 0000  | –   | –   | –   | –    |
| displaystring                   |       634 | DisplayString @ 1750                   | 0000  | 151 | 151 | 151 | All  |
| displaystringhead               |       635 | DisplayStringHead @ 1656               | 0000  | –   | 269 | –   | All  |
| displaystringheadnolog          |       636 | DisplayStringHeadNoLog @ 1740          | 0000  | –   | –   | –   | EE   |
| displaystringheadowner          |       637 | DisplayStringHeadOwner @ 1683          | 0000  | –   | 292 | –   | All  |
| displaystringheaddead           |       638 | DisplayStringHead @ 1656               | 0000  | –   | 342 | –   | EE   |
| displaystringnoname             |       639 | DisplayStringNoName @ 1624             | 0000  | –   | 262 | –   | All  |
| displaystringnonamedlg          |       640 | DisplayStringNoName @ 1624             | 0000  | –   | –   | –   | EE   |
| displaystringnonamehead         |       641 | DisplayStringNoNameHead @ 1640         | 0000  | –   | 346 | –   | EE   |
| displaystringpoint              |       642 | FloatMessageFixed @ 1706               | 0000  | –   | –   | –   | EE   |
| displaystringpointlog           |       643 | FloatMessageFixed @ 1706               | 0000  | –   | –   | –   | EE   |
| displaystringwait               |       644 | DisplayStringWait @ 1767               | 0004  | –   | 311 | –   | All  |
| doubleclicklbuttonobject        |       645 | DoubleClickLButtonObject @ 7632        | 0004  | 56  | 56  | 56  | All  |
| doubleclicklbuttonpoint         |       646 | DoubleClickLButtonPoint @ 7644         | 0004  | 55  | 55  | 55  | All  |
| doubleclickrbuttonobject        |       647 | DoubleClickLButtonObject @ 7632        | 0004  | 58  | 58  | 58  | All  |
| doubleclickrbuttonpoint         |       648 | DoubleClickLButtonPoint @ 7644         | 0004  | 57  | 57  | 57  | All  |
| dropinventory                   |       649 | DropInventory @ 4571                   | 0000  | 119 | 119 | 119 | All  |
| dropinventoryex                 |       650 | DropInventoryEX @ 4583                 | 0000  | –   | –   | 251 | –    |
| dropinventoryexexclude          |       651 | DropInventoryEX @ 4583                 | 0000  | –   | –   | 278 | –    |
| dropitem                        |       652 | DropItem @ 4540                        | 0004  | 9   | 9   | 9   | All  |

## E

| Name                   | Link line | Handler @ line                | Flags | BG1 | BG2 | IWD | Base |
| ---------------------- | --------: | ----------------------------- | ----- | --- | --- | --- | ---- |
| enablefogdither        |       653 | EnableFogDither @ 7373        | 0000  | –   | –   | –   | –    |
| enableportaltravel     |       654 | EnablePortalTravel @ 6693     | 0000  | –   | –   | –   | –    |
| enablespritedither     |       655 | EnableSpriteDither @ 7383     | 0000  | –   | –   | –   | –    |
| endcredits             |       656 | EndCredits @ 4905             | 0000  | 186 | 186 | 186 | All  |
| endcutscenemode        |       657 | EndCutSceneMode @ 845         | 0000  | 122 | 122 | 122 | All  |
| endgame                |       658 | QuitGame @ 4940               | 0000  | –   | –   | –   | –    |
| enemy                  |       659 | Enemy @ 874                   | 0000  | 10  | 10  | 10  | All  |
| equipitem              |       660 | EquipItem @ 4492              | 0000  | 11  | 11  | 11  | All  |
| equipmostdamagingmelee |       661 | EquipMostDamagingMelee @ 6746 | 0000  | 149 | 149 | 149 | All  |
| equipranged            |       662 | EquipRanged @ 6755            | 0000  | 174 | 174 | 174 | All  |
| equipweapon            |       663 | EquipWeapon @ 6765            | 0000  | –   | –   | –   | –    |
| erasejournalentry      |       664 | RemoveJournalEntry @ 3869     | 0000  | –   | 263 | –   | All  |
| escapearea             |       665 | EscapeArea @ 6263             | 0004  | 108 | 108 | 108 | All  |
| escapeareadestroy      |       666 | EscapeAreaDestroy @ 6312      | 0004  | 176 | 176 | 176 | All  |
| escapeareamove         |       667 | EscapeArea @ 6263             | 0004  | –   | 108 | 108 | –    |
| escapeareanosee        |       668 | EscapeAreaNoSee @ 6288        | 0004  | –   | 276 | –   | All  |
| escapeareaobject       |       669 | EscapeAreaObject @ 6330       | 0004  | –   | 277 | –   | All  |
| escapeareaobjectnosee  |       670 | EscapeAreaObjectNoSee @ 6360  | 0004  | –   | –   | –   | –    |
| exitpocketplane        |       671 | ExitPocketPlane @ 663         | 0000  | –   | 326 | –   | EE   |
| expansionendcredits    |       672 | ExpansionEndCredits @ 4917    | 0000  | –   | –   | 265 | –    |
| explore                |       673 | Explore @ 5434                | 0000  | 65  | 65  | 65  | All  |
| exploremapchunk        |       674 | ExploreMapChunk @ 5444        | 0000  | –   | –   | –   | –    |
| exportparty            |       675 | ExportParty @ 6210            | 0000  | –   | –   | 267 | EE   |

## F

| Name                      | Link line | Handler @ line               | Flags | BG1 | BG2 | IWD | Base |
| ------------------------- | --------: | ---------------------------- | ----- | --- | --- | --- | ---- |
| face                      |       676 | Face @ 1800                  | 0204  | 84  | 84  | 84  | All  |
| faceobject                |       677 | FaceObject @ 1821            | 0004  | –   | 229 | 229 | All  |
| facesavedlocation         |       678 | FaceSavedLocation @ 1838     | 0004  | –   | –   | –   | –    |
| fadefromblack             |       679 | FadeFromColor @ 568          | 0000  | –   | –   | –   | –    |
| fadefromcolor             |       680 | FadeFromColor @ 568          | 0000  | 203 | 203 | 203 | All  |
| fadetoandfromcolor        |       681 | FadeToAndFromColor @ 574     | 0000  | –   | –   | 253 | –    |
| fadetoblack               |       682 | FadeToColor @ 562            | 0000  | –   | –   | –   | –    |
| fadetocolor               |       683 | FadeToColor @ 562            | 0000  | 202 | 202 | 202 | All  |
| fakeeffectexpirycheck     |       684 | FakeEffectExpiryCheck @ 6794 | 0000  | –   | 322 | –   | EE   |
| fillslot                  |       685 | FillSlot @ 4451              | 0000  | –   | 258 | –   | All  |
| finalsave                 |       686 | SaveGame @ 6222              | 0000  | 190 | –   | 190 | –    |
| findtraps                 |       687 | FindTraps @ 6052             | 0000  | 13  | 13  | 13  | All  |
| fixengineroom             |       688 | FixEngineRoom @ 5927         | 0000  | –   | –   | –   | –    |
| floatmessage              |       689 | DisplayStringHead @ 1656     | 0000  | –   | –   | 241 | –    |
| floatmessagefixed         |       690 | FloatMessageFixed @ 1706     | 0000  | –   | –   | –   | –    |
| floatmessagefixedrnd      |       691 | FloatMessageFixedRnd @ 1712  | 0000  | –   | –   | –   | –    |
| floatmessagernd           |       692 | FloatMessageRnd @ 1724       | 0000  | –   | –   | –   | –    |
| floatrebus                |       693 | FloatRebus @ 7393            | 0000  | –   | –   | –   | –    |
| follow                    |       694 | Follow @ 7158                | 0200  | 89  | 89  | 89  | All  |
| followcreature            |       695 | FollowCreature @ 7169        | 0204  | –   | –   | –   | –    |
| followobjectformation     |       696 | FollowObjectFormation @ 7257 | 0204  | 215 | 215 | –   | All  |
| forceaiscript             |       697 | ForceAIScript @ 906          | 0000  | –   | –   | –   | –    |
| forceattack               |       698 | ForceAttack @ 5346           | 0000  | –   | –   | –   | –    |
| forcefacing               |       699 | ForceFacing @ 1788           | 0000  | –   | –   | –   | –    |
| forcehide                 |       700 | ForceHide @ 3184             | 0000  | –   | –   | 257 | –    |
| forceleavearealua         |       701 | ForceLeaveAreaLUA @ 3197     | 0000  | –   | –   | –   | –    |
| forcemarkedspell          |       702 | ForceMarkedSpell @ 5706      | 0000  | –   | –   | –   | –    |
| forcerandomencounter      |       703 | ForceRandomEncounter @ 7823  | 0000  | –   | –   | –   | EE   |
| forcerandomencounterentry |       704 | ForceRandomEncounter @ 7823  | 0000  | –   | –   | –   | –    |
| forcespell                |       705 | ForceSpell @ 2722            | 4204  | 113 | 113 | 113 | All  |
| forcespellres             |       706 | ForceSpell @ 2722            | 4204  | 113 | 113 | –   | –    |
| forcespellresnofeedback   |       707 | ForceSpell @ 2722            | 4204  | –   | –   | –   | –    |
| forcespellpoint           |       708 | ForceSpellPoint @ 2734       | 4204  | 114 | 114 | 114 | All  |
| forcespellpointres        |       709 | ForceSpellPoint @ 2734       | 4204  | 114 | 114 | –   | –    |
| forcespellpointrange      |       710 | ForceSpellPointRange @ 2739  | 0204  | –   | 319 | –   | All  |
| forcespellpointrangeres   |       711 | ForceSpellPointRange @ 2739  | 0204  | –   | 319 | –   | –    |
| forcespellrange           |       712 | ForceSpellRange @ 2727       | 0204  | –   | 318 | –   | All  |
| forcespellrangeres        |       713 | ForceSpellRange @ 2727       | 0204  | –   | 318 | –   | –    |
| forceusecontainer         |       714 | ForceUseContainer @ 5893     | 0004  | –   | –   | –   | –    |
| formation                 |       715 | Formation @ 7288             | 0004  | 47  | 47  | 47  | All  |
| fullheal                  |       716 | FullHeal @ 4074              | 0000  | –   | –   | –   | –    |
| fullhealex                |       717 | FullHeal @ 4074              | 0000  | –   | –   | –   | –    |

## G

| Name                  | Link line | Handler @ line               | Flags | BG1 | BG2 | IWD | Base |
| --------------------- | --------: | ---------------------------- | ----- | --- | --- | --- | ---- |
| gameover              |       718 | QuitGame @ 4940              | 0000  | –   | –   | –   | EE   |
| generatemodronmaze    |       719 | GenerateMaze @ 5922          | 0000  | –   | –   | –   | –    |
| generatepartymember   |       720 | GeneratePartyMember @ 7353   | 0000  | –   | –   | –   | –    |
| getitem               |       721 | GetItem @ 4155               | 0000  | 14  | 14  | 14  | All  |
| getstat               |       722 | GetStat @ 6547               | 0000  | –   | –   | –   | –    |
| giveexperience        |       723 | AddXPObject @ 2947           | 0000  | –   | –   | –   | –    |
| givegoldforce         |       724 | CreatePartyGold @ 2882       | 0000  | 171 | 171 | 171 | All  |
| giveitem              |       725 | GiveItem @ 4214              | 0000  | 15  | 15  | 15  | All  |
| giveitemcreate        |       726 | CreateItem @ 4223            | 0000  | 140 | 140 | 140 | All  |
| giveobjectgoldglobal  |       727 | GiveObjectGoldGlobal @ 2936  | 0000  | –   | –   | –   | EE   |
| giveorder             |       728 | GiveOrder @ 5203             | 0000  | 16  | 16  | 16  | All  |
| givepartyallequipment |       729 | GivePartyAllEquipment @ 4605 | 0000  | –   | 224 | –   | All  |
| givepartygold         |       730 | GivePartyGold @ 2887         | 0000  | 118 | 118 | 118 | All  |
| givepartygoldglobal   |       731 | GivePartyGoldGlobal @ 2867   | 0000  | 141 | 141 | 141 | All  |
| globaladdglobal       |       732 | GlobalAddGlobal @ 3421       | 0008  | –   | –   | –   | –    |
| globalandglobal       |       733 | GlobalAndGlobal @ 3461       | 0008  | –   | –   | –   | –    |
| globalband            |       734 | GlobalBAnd @ 3514            | 0008  | –   | –   | –   | –    |
| globalbandglobal      |       735 | GlobalBAndGlobal @ 3488      | 0008  | –   | –   | –   | –    |
| globalbitglobal       |       736 | GlobalBitGlobal @ 3775       | 0008  | –   | –   | 248 | –    |
| globalbor             |       737 | GlobalBOr @ 3506             | 0008  | –   | –   | –   | –    |
| globalborglobal       |       738 | GlobalBOrGlobal @ 3479       | 0008  | –   | –   | –   | –    |
| globalmax             |       739 | GlobalMax @ 3530             | 0008  | –   | –   | –   | –    |
| globalmaxglobal       |       740 | GlobalMaxGlobal @ 3580       | 0008  | –   | –   | –   | –    |
| globalmin             |       741 | GlobalMin @ 3538             | 0008  | –   | –   | –   | –    |
| globalminglobal       |       742 | GlobalMinGlobal @ 3589       | 0008  | –   | –   | –   | –    |
| globalorglobal        |       743 | GlobalOrGlobal @ 3470        | 0008  | –   | –   | –   | –    |
| globalset             |       744 | SetGlobal @ 108              | 0008  | –   | –   | –   | –    |
| globalsetglobal       |       745 | GlobalSetGlobal @ 3406       | 0008  | –   | –   | –   | –    |
| globalshl             |       746 | GlobalShL @ 3554             | 0008  | –   | –   | –   | –    |
| globalshlglobal       |       747 | GlobalShLGlobal @ 3598       | 0008  | –   | –   | –   | –    |
| globalshout           |       748 | GlobalShout @ 5180           | 0000  | –   | 212 | 212 | All  |
| globalshr             |       749 | GlobalShR @ 3567             | 0008  | –   | –   | –   | –    |
| globalshrglobal       |       750 | GlobalShRGlobal @ 3609       | 0008  | –   | –   | –   | –    |
| globalsubglobal       |       751 | GlobalSubGlobal @ 3452       | 0008  | –   | –   | –   | –    |
| globalxor             |       752 | GlobalXor @ 3522             | 0008  | –   | –   | –   | –    |
| globalxorglobal       |       753 | GlobalXorGlobal @ 3497       | 0008  | –   | –   | –   | –    |
| gotostartscreen       |       754 | QuitGame @ 4940              | 0000  | –   | 325 | –   | EE   |
| groupattack           |       755 | GroupAttack @ 5419           | 0000  | 94  | 94  | 94  | All  |

## H

| Name          | Link line | Handler @ line       | Flags | BG1 | BG2 | IWD | Base |
| ------------- | --------: | -------------------- | ----- | --- | --- | --- | ---- |
| help          |       756 | Help @ 5192          | 0000  | 17  | 17  | 17  | All  |
| hide          |       757 | Hide @ 6061          | 0000  | 18  | 18  | 18  | All  |
| hideareaonmap |       758 | HideAreaOnMap @ 5131 | 0000  | –   | 251 | –   | All  |
| hidecreature  |       759 | HideCreature @ 3158  | 0000  | –   | –   | 233 | –    |
| hidegui       |       760 | HideGUI @ 2023       | 0000  | –   | 286 | 273 | All  |

## I

| Name                      | Link line | Handler @ line                   | Flags | BG1 | BG2 | IWD | Base |
| ------------------------- | --------: | -------------------------------- | ----- | --- | --- | --- | ---- |
| incinternal               |       761 | IncInternal @ 3889               | 0000  | –   | –   | –   | –    |
| incrementinternal         |       762 | IncInternal @ 3889               | 0000  | –   | –   | 240 | –    |
| incmoraleai               |       763 | IncMoraleAI @ 3020               | 0000  | –   | 222 | –   | All  |
| incrementchapter          |       764 | IncrementChapter @ 3713          | 0000  | 161 | 161 | 161 | All  |
| incrementextraproficiency |       765 | IncrementExtraProficiency @ 3845 | 0000  | –   | –   | –   | –    |
| incrementglobal           |       766 | IncrementGlobal @ 3431           | 0008  | 109 | 109 | 109 | All  |
| incrementglobalonce       |       767 | IncrementGlobalOnce @ 3440       | 0008  | –   | –   | 243 | EE   |
| incrementglobalonceex     |       768 | IncrementGlobalOnce @ 3440       | 0000  | –   | –   | –   | –    |
| incrementkillstat         |       769 | IncrementKillStat @ 7414         | 0000  | –   | –   | –   | –    |
| incrementproficiency      |       770 | IncrementProficiency @ 3830      | 0000  | –   | –   | –   | –    |
| interact                  |       771 | Interact @ 2334                  | 0000  | 168 | 168 | 168 | All  |

## J

| Name                | Link line | Handler @ line            | Flags | BG1 | BG2 | IWD | Base |
| ------------------- | --------: | ------------------------- | ----- | --- | --- | --- | ---- |
| joinparty           |       772 | JoinParty @ 3100          | 0000  | 19  | 19  | 19  | All  |
| joinpartyoverride   |       773 | JoinParty @ 3100          | 0000  | –   | –   | –   | EE   |
| journalentrydone    |       774 | SetQuestDone @ 3861       | 0000  | –   | –   | 245 | –    |
| jumptoobject        |       775 | JumpToObject @ 625        | 0000  | –   | –   | –   | EE   |
| jumptopoint         |       776 | JumpToPoint @ 581         | 0000  | 48  | 48  | 48  | All  |
| jumptopointinstant  |       777 | JumpToPointInstant @ 598  | 0000  | –   | –   | 260 | –    |
| jumptosavedlocation |       778 | JumpToSavedLocation @ 610 | 0000  | –   | –   | –   | –    |

## K

| Name             | Link line | Handler @ line          | Flags | BG1 | BG2 | IWD | Base |
| ---------------- | --------: | ----------------------- | ----- | --- | --- | --- | ---- |
| kill             |       779 | Kill @ 4037             | 0000  | 131 | 131 | 131 | All  |
| killfloatmessage |       780 | KillFloatMessage @ 1673 | 0000  | –   | –   | –   | –    |

## L

| Name                   | Link line | Handler @ line                | Flags | BG1 | BG2 | IWD | Base |
| ---------------------- | --------: | ----------------------------- | ----- | --- | --- | --- | ---- |
| layhands               |       781 | NoAction @ 98                 | 0000  | 20  | 20  | 20  | All  |
| leader                 |       782 | Leader @ 7146                 | 0200  | 88  | 88  | 88  | All  |
| leavearea              |       783 | LeaveAreaLUA @ 3219           | 0000  | 91  | 91  | 91  | All  |
| leavearealua           |       784 | LeaveAreaLUA @ 3219           | 0000  | 110 | 110 | 110 | All  |
| leavearealuaentry      |       785 | LeaveAreaLUAEntry @ 3240      | 0004  | –   | 350 | –   | EE   |
| leavearealuapanic      |       786 | LeaveAreaLUAPanic @ 3266      | 0000  | 189 | 189 | 189 | All  |
| leavearealuapanicentry |       787 | LeaveAreaLUAPanicEntry @ 3276 | 0000  | –   | 351 | –   | EE   |
| leaveparty             |       788 | LeaveParty @ 3145             | 0000  | 21  | 21  | 21  | All  |
| lock                   |       789 | Lock @ 2354                   | 0000  | 195 | 195 | 195 | All  |
| lockscroll             |       790 | LockScroll @ 2029             | 0000  | 135 | 135 | 135 | All  |
| log                    |       791 | Debug @ 3824                  | 0000  | –   | –   | 246 | –    |
| losegame               |       792 | QuitGame @ 4940               | 0000  | –   | –   | –   | –    |

## M

| Name                      | Link line | Handler @ line                  | Flags | BG1 | BG2 | IWD | Base |
| ------------------------- | --------: | ------------------------------- | ----- | --- | --- | --- | ---- |
| makeglobal                |       793 | MakeGlobal @ 2820               | 0000  | –   | 336 | –   | EE   |
| makeglobaloverride        |       794 | MakeGlobalOverride @ 2830       | 0000  | –   | –   | –   | EE   |
| makeunselectable          |       795 | MakeUnselectable @ 3805         | 0000  | 182 | 182 | 182 | All  |
| markobject                |       796 | MarkObject @ 5624               | 0000  | –   | –   | –   | –    |
| markspellandobject        |       797 | MarkSpellAndObject @ 5639       | 0000  | –   | –   | –   | –    |
| moraledec                 |       798 | MoraleDec @ 3068                | 0000  | 104 | 104 | 104 | All  |
| moraleinc                 |       799 | MoraleInc @ 3050                | 0000  | 103 | 103 | 103 | All  |
| moraleset                 |       800 | MoraleSet @ 3030                | 0000  | 102 | 102 | 102 | All  |
| matchhp                   |       801 | MatchHP @ 7022                  | 0000  | –   | –   | –   | –    |
| movebetweenareas          |       802 | MoveBetweenAreas @ 2674         | 0000  | –   | 225 | –   | All  |
| movebetweenareaseffect    |       803 | MoveBetweenAreas @ 2674         | 0000  | –   | 225 | –   | –    |
| movecontainercontents     |       804 | MoveContainerContents @ 5992    | 0000  | –   | –   | –   | EE   |
| movecursorpoint           |       805 | MoveCursorPoint @ 6725          | 0000  | 59  | 59  | 59  | All  |
| moveglobal                |       806 | MoveGlobal @ 732                | 0000  | 197 | 197 | 197 | All  |
| moveglobalobject          |       807 | MoveGlobalObject @ 746          | 0000  | –   | 291 | –   | All  |
| moveglobalobjectoffscreen |       808 | MoveGlobalObjectOffScreen @ 751 | 0000  | –   | 234 | –   | All  |
| moveglobalsto             |       809 | MoveGlobalsTo @ 698             | 0000  | –   | 310 | –   | All  |
| movetocenterofscreen      |       811 | MoveToCenterOfScreen @ 1560     | 0004  | –   | 239 | –   | All  |
| movetocampaign            |       812 | MoveToCampaign @ 7905           | 0004  | –   | –   | –   | EE   |
| movetoexpansion           |       813 | MoveToExpansion @ 654           | 0004  | –   | 343 | –   | EE   |
| movetoobject              |       814 | MoveToObject @ 1494             | 0204  | 22  | 22  | 22  | All  |
| movetoobjectfollow        |       815 | MoveToObjectFollow @ 1504       | 0204  | 180 | 180 | 180 | All  |
| movetoobjectnointerrupt   |       816 | MoveToObjectNoInterrupt @ 1484  | 0204  | 208 | 208 | –   | All  |
| movetoobjectoffset        |       817 | MoveToObject @ 1494             | 0204  | –   | –   | –   | EE   |
| movetoobjectuntilsee      |       818 | MoveToObjectUntilSee @ 1499     | 0204  | –   | –   | 263 | –    |
| movetooffset              |       819 | MoveToOffset @ 1580             | 0204  | 107 | 107 | 107 | All  |
| movetopoint               |       820 | MoveToPoint @ 1313              | 0204  | 23  | 23  | 23  | All  |
| movetopointnointerrupt    |       821 | MoveToPointNoInterrupt @ 1219   | 0204  | 207 | 207 | –   | All  |
| movetopointnorecticle     |       822 | MoveToPointNoRecticle @ 1202    | 0204  | 90  | 90  | 90  | All  |
| movetosavedlocation       |       823 | MoveToSavedLocation @ 1341      | 000C  | –   | 297 | –   | –    |
| movetosavedlocationn      |       825 | MoveToSavedLocation @ 1341      | 000C  | –   | 297 | –   | All  |
| moveviewobject            |       826 | MoveViewObject @ 1160           | 0000  | 50  | 50  | 50  | All  |
| moveviewpoint             |       827 | MoveViewPoint @ 1152            | 0000  | 49  | 49  | 49  | All  |
| moveviewpointuntildone    |       828 | MoveViewPointUntilDone @ 1170   | 0004  | –   | –   | 264 | –    |
| multiplayersync           |       829 | MultiPlayerSync @ 7772          | 0000  | 183 | 183 | 183 | All  |

## N

| Name         | Link line | Handler @ line       | Flags | BG1 | BG2 | IWD | Base |
| ------------ | --------: | -------------------- | ----- | --- | --- | --- | ---- |
| nidspecial1  |       830 | NIDSpecial1 @ 2239   | 0304  | 70  | 70  | 70  | All  |
| nidspecial2  |       831 | NIDSpecial2 @ 2244   | 0004  | 71  | 71  | 71  | All  |
| nidspecial3  |       832 | Attack @ 5323        | 0304  | 72  | 72  | 72  | All  |
| nidspecial4  |       833 | ProtectObject @ 7228 | 0304  | 73  | 73  | 73  | All  |
| nidspecial5  |       834 | UseItem @ 6848       | 0304  | 74  | 74  | 74  | All  |
| nidspecial6  |       835 | Spell @ 2690         | 0304  | 75  | 75  | 75  | All  |
| nidspecial7  |       836 | SpellNoDec @ 2703    | 0304  | 76  | 76  | 76  | All  |
| nidspecial8  |       837 | SpellPoint @ 2696    | 0204  | 77  | 77  | 77  | All  |
| nidspecial9  |       838 | ToggleDoor @ 2615    | 0004  | 78  | 78  | 78  | All  |
| nidspecial10 |       839 | NoAction @ 98        | 0000  | 79  | 79  | 79  | All  |
| nidspecial11 |       840 | NoAction @ 98        | 0000  | 80  | 80  | 80  | All  |
| nidspecial12 |       841 | NoAction @ 98        | 0000  | 81  | 81  | 81  | All  |
| noaction     |       842 | NoAction @ 98        | 0000  | 0   | 0   | 0   | All  |

## O

| Name                   | Link line | Handler @ line                | Flags | BG1 | BG2 | IWD | Base |
| ---------------------- | --------: | ----------------------------- | ----- | --- | --- | --- | ---- |
| opendoor               |       843 | OpenDoor @ 2575               | 0000  | 143 | 143 | 143 | All  |
| overrideareadifficulty |       844 | OverrideAreaDifficulty @ 7892 | 0000  | –   | –   | –   | –    |

## P

| Name                  | Link line | Handler @ line               | Flags | BG1 | BG2 | IWD | Base |
| --------------------- | --------: | ---------------------------- | ----- | --- | --- | --- | ---- |
| panic                 |       845 | Panic @ 5098                 | 0200  | 24  | 24  | 24  | All  |
| permanentstatchange   |       846 | PermanentStatChange @ 337    | 0000  | –   | –   | –   | –    |
| pausegame             |       847 | PauseGame @ 6568             | 0004  | –   | 218 | –   | All  |
| picklock              |       848 | PickLock @ 2523              | 0004  | 145 | 145 | 145 | All  |
| pickpockets           |       849 | PickPockets @ 4675           | 0004  | 25  | 25  | 25  | All  |
| pickupitem            |       850 | PickUpItem @ 6389            | 0000  | –   | 257 | –   | All  |
| playbardsong          |       851 | PlayBardSong @ 6031          | 0200  | –   | –   | 276 | –    |
| playdead              |       852 | PlayDead @ 3307              | 0204  | 40  | 40  | 40  | All  |
| playdeadinterruptable |       853 | PlayDeadInterruptible @ 3329 | 0204  | –   | 290 | –   | All  |
| playerdialog          |       854 | PlayerDialogue @ 2233        | 0024  | 139 | 139 | 139 | All  |
| playerdialogue        |       855 | PlayerDialogue @ 2233        | 0024  | –   | 139 | –   | –    |
| playsequence          |       856 | PlaySequence @ 2169          | 0000  | –   | –   | 235 | –    |
| playsequenceglobal    |       857 | PlaySequenceGlobal @ 2176    | 0000  | –   | –   | –   | –    |
| playsequencetimed     |       858 | PlaySequenceTimed @ 2118     | 0000  | –   | –   | –   | –    |
| playsong              |       859 | StartSong @ 1861             | 0000  | –   | 317 | –   | All  |
| playsound             |       860 | PlaySound @ 1933             | 0000  | 26  | 26  | 26  | All  |
| playsoundnotranged    |       861 | PlaySoundNotRanged @ 1951    | 0000  | –   | –   | –   | EE   |
| playsoundpoint        |       862 | PlaySoundPoint @ 1945        | 0000  | –   | –   | –   | –    |
| plunder               |       863 | Plunder @ 4623               | 0204  | –   | –   | –   | –    |
| polymorph             |       864 | Polymorph @ 6171             | 0000  | 146 | 146 | 146 | All  |
| polymorphcopy         |       865 | PolymorphCopy @ 6180         | 0000  | –   | 270 | –   | All  |
| polymorphcopybase     |       866 | PolymorphCopyBase @ 6195     | 0000  | –   | 285 | –   | All  |
| polymorphex           |       867 | Polymorph @ 6171             | 0000  | –   | –   | –   | –    |
| protectobject         |       868 | ProtectObject @ 7228         | 0000  | 87  | 87  | 87  | All  |
| protectpoint          |       869 | ProtectPoint @ 7213          | 0004  | 27  | 27  | 27  | All  |

## Q

| Name     | Link line | Handler @ line  | Flags | BG1 | BG2 | IWD | Base |
| -------- | --------: | --------------- | ----- | --- | --- | --- | ---- |
| quitgame |       870 | QuitGame @ 4940 | 0000  | –   | –   | –   | –    |

## R

| Name                              | Link line | Handler @ line                           | Flags | BG1 | BG2 | IWD | Base |
| --------------------------------- | --------: | ---------------------------------------- | ----- | --- | --- | --- | ---- |
| randomfly                         |       871 | RandomFly @ 5809                         | 0204  | 100 | 100 | 100 | All  |
| randomrun                         |       872 | RandomRun @ 5768                         | 0204  | –   | –   | –   | –    |
| randomturn                        |       873 | RandomTurn @ 6117                        | 0004  | 130 | 130 | 130 | All  |
| randomwalk                        |       874 | RandomWalk @ 5758                        | 0204  | 85  | 85  | 85  | All  |
| randomwalktime                    |       875 | RandomWalk @ 5758                        | 0204  | –   | –   | –   | EE   |
| randomwalkcontinuous              |       876 | RandomWalkContinuous @ 5778              | 0204  | 200 | 200 | 200 | All  |
| randomwalkcontinuoustime          |       877 | RandomWalkContinuous @ 5778              | 0204  | –   | –   | –   | EE   |
| realsetglobaltimer                |       878 | RealSetGlobalTimer @ 176                 | 0008  | –   | 268 | –   | All  |
| reallyforcespell                  |       879 | ReallyForceSpell @ 2746                  | 4204  | 181 | 181 | 181 | All  |
| reallyforcespellres               |       880 | ReallyForceSpell @ 2746                  | 4204  | 181 | 181 | –   | –    |
| reallyforcespelldead              |       881 | ReallyForceSpellDead @ 2761              | 0004  | –   | 240 | –   | All  |
| reallyforcespelldeadres           |       882 | ReallyForceSpellDead @ 2761              | 0004  | –   | 240 | –   | –    |
| reallyforcespelllevel             |       883 | ReallyForceSpell @ 2746                  | 0204  | –   | –   | –   | –    |
| reallyforcespellpoint             |       884 | ReallyForceSpellPoint @ 2754             | 0204  | –   | 337 | –   | EE   |
| reallyforcespellpointres          |       885 | ReallyForceSpellPoint @ 2754             | 0204  | –   | 337 | –   | –    |
| recoil                            |       886 | Recoil @ 3372                            | 0200  | 39  | 39  | 39  | All  |
| regainpaladinhood                 |       887 | RegainPaladinHood @ 4120                 | 0000  | –   | 283 | –   | All  |
| regainrangerhood                  |       888 | RegainRangerHood @ 4136                  | 0000  | –   | 284 | –   | All  |
| removeareaflag                    |       889 | RemoveAreaFlag @ 72                      | 0000  | –   | 333 | –   | EE   |
| removeareatype                    |       890 | RemoveAreaType @ 92                      | 0000  | –   | 331 | –   | EE   |
| removefamiliar                    |       891 | RemoveFamiliar @ 202                     | 0000  | –   | 217 | –   | All  |
| removejournalentry                |       892 | RemoveJournalEntry @ 3869                | 0000  | –   | –   | –   | –    |
| removemapnote                     |       893 | RemoveMapnote @ 5219                     | 0000  | –   | 328 | –   | EE   |
| removepaladinhood                 |       894 | RemovePaladinHood @ 4090                 | 0000  | –   | 281 | –   | All  |
| removerangerhood                  |       895 | RemoveRangerHood @ 4105                  | 0000  | –   | 282 | –   | All  |
| removespell                       |       896 | RemoveSpell @ 5483                       | 0000  | 147 | 147 | 147 | All  |
| removestoreitem                   |       897 | RemoveStoreItem @ 7839                   | 0000  | –   | –   | –   | EE   |
| removetraps                       |       898 | RemoveTraps @ 2442                       | 0004  | 28  | 28  | 28  | All  |
| removeworldmapareaflag            |       899 | RemoveWorldmapAreaFlag @ 5150            | 0000  | –   | –   | –   | EE   |
| reputationinc                     |       900 | ReputationInc @ 4068                     | 0000  | 163 | 163 | 163 | All  |
| reputationset                     |       901 | ReputationSet @ 4063                     | 0000  | 162 | 162 | 162 | All  |
| reserved                          |       902 | –                                        | 0000  | –   | –   | –   | –    |
| resetfogofwar                     |       903 | UndoExplore @ 5439                       | 0000  | –   | –   | –   | –    |
| resetjoinrequests                 |       904 | –                                        | 0000  | –   | –   | 272 | –    |
| resetmorale                       |       905 | ResetMorale @ 3087                       | 0000  | –   | –   | –   | EE   |
| resetplayerai                     |       906 | ResetPlayerAI @ 921                      | 0000  | –   | –   | –   | EE   |
| rest                              |       907 | Rest @ 5571                              | 0200  | 96  | 96  | 96  | All  |
| restnospells                      |       908 | RestNoSpells @ 5583                      | 0000  | –   | 243 | –   | All  |
| restorepartylocations             |       909 | RestorePartyLocation @ 1538              | 0000  | –   | 237 | –   | All  |
| restorezoomlevel                  |       910 | RestoreZoomLevel @ 7966                  | 0000  | –   | –   | –   | EE   |
| restparty                         |       911 | RestParty @ 5548                         | 0000  | –   | 230 | 230 | All  |
| restpartyex                       |       912 | RestPartyEx @ 5557                       | 0000  | –   | –   | –   | –    |
| restuntilhealed                   |       913 | RestUntilHealed @ 5594                   | 0000  | –   | –   | 258 | –    |
| returntosavedlocation             |       915 | ReturnToSavedLocation @ 1360             | 0204  | –   | –   | 237 | –    |
| returntosavedlocationdelete       |       916 | ReturnToSavedLocationDelete @ 1418       | 0204  | –   | –   | 262 | –    |
| returntosavedplace                |       917 | ReturnToSavedLocation @ 1360             | 0204  | –   | –   | –   | –    |
| returntostartloc                  |       918 | ReturnToStartLocation @ 1447             | 0204  | –   | –   | –   | –    |
| revealareaonmap                   |       919 | RevealAreaOnMap @ 5120                   | 0000  | 170 | 170 | 170 | All  |
| runawayfrom                       |       920 | RunAwayFrom @ 1598                       | 0204  | 29  | 29  | 29  | All  |
| runawayfromex                     |       921 | RunAwayFrom @ 1598                       | 0204  | –   | –   | –   | –    |
| runawayfromnointerrupt            |       922 | RunAwayFromNoInterrupt @ 1608            | 0204  | 184 | 184 | 184 | All  |
| runawayfromnointerruptnoleavearea |       923 | RunAwayFromNoInterruptNoLeaveArea @ 1613 | 0204  | –   | –   | –   | EE   |
| runawayfromnoleavearea            |       924 | RunAwayFromNoLeaveArea @ 1603            | 0204  | –   | –   | 250 | EE   |
| runawayfrompoint                  |       925 | RunAwayFromPoint @ 1619                  | 0204  | –   | –   | –   | –    |
| runfollow                         |       926 | RunAwayFrom @ 1598                       | 0204  | –   | –   | –   | –    |
| runningattack                     |       927 | RunningAttack @ 5301                     | 0204  | –   | –   | –   | –    |
| runningattacknosound              |       928 | RunningAttackNoSound @ 5257              | 0204  | –   | –   | –   | –    |
| runtoobject                       |       929 | RunToObject @ 1489                       | 0204  | –   | –   | –   | –    |
| runtopoint                        |       930 | RunToPoint @ 1256                        | 0004  | –   | –   | –   | –    |
| runtopointnorecticle              |       931 | RunToPointNoRecticle @ 1238              | 0204  | –   | –   | –   | –    |
| runtosavedlocation                |       932 | RunToSavedLocation @ 1387                | 0204  | –   | –   | –   | –    |

## S

| Name                             | Link line | Handler @ line                          | Flags | BG1 | BG2 | IWD | Base |
| -------------------------------- | --------: | --------------------------------------- | ----- | --- | --- | --- | ---- |
| savegame                         |       933 | SaveGame @ 6222                         | 0000  | –   | 190 | 275 | All  |
| savelocation                     |       934 | SaveLocation @ 979                      | 0000  | –   | 244 | –   | All  |
| saveplace                        |       935 | SaveLocation @ 979                      | 0000  | –   | –   | –   | –    |
| saveobjectlocation               |       936 | SaveObjectLocation @ 1029               | 0000  | –   | 245 | –   | All  |
| screenshake                      |       937 | ScreenShake @ 2004                      | 0000  | –   | 254 | –   | All  |
| selectweaponability              |       938 | SelectWeaponAbility @ 6814              | 0000  | 92  | 92  | 92  | All  |
| sendtrigger                      |       939 | SendTrigger @ 5159                      | 0000  | 62  | 62  | 62  | All  |
| setanimstate                     |       940 | PlaySequence @ 2169                     | 0200  | –   | –   | –   | –    |
| setapparentnamestrref            |       941 | SetApparentName @ 3996                  | 0000  | –   | –   | –   | –    |
| setareaflags                     |       942 | SetAreaFlags @ 78                       | 0000  | –   | –   | –   | –    |
| setarearestflag                  |       943 | SetAreaRestFlag @ 55                    | 0000  | –   | 321 | –   | EE   |
| setareascript                    |       944 | SetAreaScript @ 936                     | 0000  | –   | –   | –   | EE   |
| setbeeninpartyflags              |       945 | SetBeenInPartyFlags @ 3734              | 0000  | –   | 324 | –   | EE   |
| setbestweapon                    |       946 | SetBestWeapon @ 6774                    | 0000  | –   | –   | 255 | –    |
| setcorpseenabled                 |       947 | AmbientActivate @ 2071                  | 0000  | –   | –   | –   | –    |
| setcutscenelite                  |       948 | SetCursorState @ 827                    | 0000  | –   | 338 | –   | –    |
| setcursorstate                   |       949 | SetCursorState @ 827                    | 0000  | –   | 338 | –   | EE   |
| setcreatureareaflag              |       950 | SetCreatureAreaFlag @ 3745              | 0000  | –   | –   | –   | –    |
| setcriticalpathobject            |       951 | SetCriticalPathObject @ 3719            | 0000  | –   | –   | –   | –    |
| setcutscenebreakable             |       952 | SetCutSceneBreakable @ 866              | 0000  | –   | –   | –   | EE   |
| setdialog                        |       953 | SetDialogue @ 2182                      | 0000  | 138 | 138 | 138 | All  |
| setdialogrange                   |       954 | SetDialogueRange @ 5733                 | 0000  | –   | –   | –   | –    |
| setdialogue                      |       955 | SetDialogue @ 2182                      | 0000  | –   | 138 | –   | –    |
| setdialoguerange                 |       956 | SetDialogueRange @ 5733                 | 0000  | –   | –   | 256 | –    |
| setdoorflag                      |       957 | SetDoorFlag @ 2406                      | 0000  | –   | –   | –   | –    |
| setdoorlocked                    |       958 | SetDoorLocked @ 2390                    | 0000  | –   | –   | –   | –    |
| setencounterprobability          |       959 | SetEncounterProbability @ 6465          | 0000  | –   | 347 | –   | EE   |
| setextendednight                 |       960 | SetExtendedNight @ 45                   | 0000  | –   | –   | –   | –    |
| setfaction                       |       961 | SetFaction @ 438                        | 0000  | –   | –   | –   | –    |
| setfavouritestokens              |       962 | SetPCStatsTokens @ 7796                 | 0000  | –   | –   | –   | –    |
| setgabber                        |       963 | SetGabber @ 4049                        | 0000  | –   | 249 | –   | All  |
| setglobal                        |       964 | SetGlobal @ 108                         | 0008  | 30  | 30  | 30  | All  |
| setglobalrandom                  |       965 | SetGlobalRandom @ 113                   | 0008  | –   | –   | –   | EE   |
| setglobalrandomplus              |       966 | SetGlobalRandom @ 113                   | 0008  | –   | –   | –   | –    |
| setglobaltimer                   |       967 | SetGlobalTimer @ 138                    | 0008  | 115 | 115 | 115 | All  |
| setglobaltimeronce               |       968 | SetGlobalTimerOnce @ 165                | 0008  | –   | –   | –   | –    |
| setglobaltimerrandom             |       969 | SetGlobalTimerRandom @ 147              | 0008  | –   | –   | –   | EE   |
| setglobaltint                    |       970 | SetGlobalTint @ 5742                    | 0000  | –   | –   | –   | –    |
| sethomelocation                  |       971 | SetHomeLocation @ 5049                  | 0000  | –   | 261 | –   | All  |
| sethp                            |       972 | SetHP @ 452                             | 0000  | –   | –   | 254 | –    |
| sethppercent                     |       973 | SetHPPercent @ 466                      | 0000  | –   | –   | –   | –    |
| setinternal                      |       974 | SetInternal @ 3874                      | 0000  | –   | –   | 239 | –    |
| setinterrupt                     |       975 | SetInterrupt @ 6805                     | 3000  | 86  | 86  | 86  | All  |
| setitemflags                     |       976 | SetItemFlags @ 4315                     | 0000  | –   | –   | –   | EE   |
| setleavepartydialogfile          |       977 | SetLeavePartyDialogFile @ 3679          | 0000  | 175 | 175 | 175 | All  |
| setleavepartydialoguefile        |       978 | SetLeavePartyDialogFile @ 3679          | 0000  | –   | 175 | –   | –    |
| setmarkedspell                   |       979 | SetMarkedSpell @ 5715                   | 0000  | –   | –   | –   | –    |
| setmasterarea                    |       980 | SetMasterArea @ 5061                    | 0000  | 185 | 185 | 185 | All  |
| setmazeeasier                    |       981 | SetMazeEasier @ 5906                    | 0000  | –   | –   | –   | –    |
| setmazeharder                    |       982 | SetMazeHarder @ 5914                    | 0000  | –   | –   | –   | –    |
| setmoraleai                      |       983 | SetMoraleAI @ 3011                      | 0000  | –   | 221 | –   | All  |
| setmusic                         |       984 | SetMusic @ 1922                         | 0000  | –   | –   | –   | EE   |
| setmytarget                      |       985 | SetMyTarget @ 2157                      | 0000  | –   | –   | –   | –    |
| setname                          |       986 | SetName @ 4007                          | 0000  | –   | 288 | –   | All  |
| setnamelessclass                 |       987 | SetNamelessClass @ 267                  | 0000  | –   | –   | –   | –    |
| setnamelessdeath                 |       988 | SetNamelessDeath @ 7739                 | 0000  | –   | –   | –   | –    |
| setnamelessdeathparty            |       989 | SetNamelessDeathParty @ 7750            | 0000  | –   | –   | –   | –    |
| setnamelessdisguise              |       990 | SetNamelessDisguise @ 276               | 0000  | –   | –   | –   | –    |
| setnooneontrigger                |       991 | SetNoOneOnTrigger @ 6581                | 0000  | –   | –   | –   | –    |
| setnowaitx                       |       992 | NoAction @ 98                           | 0000  | –   | –   | –   | EE   |
| setnumtimestalkedto              |       993 | SetNumTimesTalkedTo @ 3664              | 0000  | 166 | 166 | 166 | All  |
| setoriginalclass                 |       994 | SetOriginalClass @ 7778                 | 0000  | –   | –   | –   | –    |
| setplayersound                   |       995 | SetPlayerSound @ 944                    | 0000  | –   | 320 | –   | All  |
| setquestdone                     |       996 | SetQuestDone @ 3861                     | 0000  | –   | 235 | –   | All  |
| setregularnamestrref             |       997 | SetRegularName @ 4017                   | 0000  | –   | –   | –   | –    |
| setrestencounterchance           |       998 | SetRestEncounterChance @ 4897           | 0000  | –   | –   | –   | –    |
| setrestencounterprobabilityday   |       999 | SetRestEncounterProbabilityDay @ 4884   | 0000  | –   | 314 | –   | All  |
| setrestencounterprobabilitynight |      1000 | SetRestEncounterProbabilityNight @ 4890 | 0000  | –   | 315 | –   | All  |
| setsavedlocation                 |      1001 | SetSavedLocation @ 988                  | 0000  | –   | –   | 236 | –    |
| setsavedlocationpoint            |      1002 | SetSavedLocationPoint @ 1007            | 0000  | –   | –   | 249 | –    |
| setscriptname                    |      1003 | SetScriptName @ 5512                    | 0000  | –   | –   | –   | –    |
| setselection                     |      1004 | SetSelection @ 7086                     | 0000  | –   | –   | –   | –    |
| setsequence                      |      1005 | PlaySequence @ 2169                     | 0000  | –   | 345 | –   | EE   |
| setstartpos                      |      1006 | SetStartPos @ 1020                      | 0000  | –   | –   | 269 | –    |
| setteam                          |      1007 | SetTeam @ 501                           | 0000  | –   | –   | –   | –    |
| setteambit                       |      1008 | SetTeamBit @ 517                        | 0000  | –   | –   | –   | –    |
| settextcolor                     |      1009 | SetTextColor @ 3760                     | 0000  | –   | –   | –   | –    |
| settrackstring                   |      1010 | SetTrackString @ 7712                   | 0000  | –   | –   | –   | –    |
| settoken                         |      1011 | SetToken @ 3281                         | 0000  | –   | 247 | –   | All  |
| settoken2da                      |      1012 | SetToken2DA @ 7693                      | 0000  | –   | –   | –   | –    |
| settokenglobal                   |      1013 | SetTokenGlobal @ 3289                   | 0008  | –   | 335 | –   | EE   |
| settokenobject                   |      1014 | SetTokenObject @ 3296                   | 0000  | –   | 248 | –   | All  |
| setupwish                        |      1015 | SetupWish @ 7673                        | 0000  | –   | 348 | –   | EE   |
| setupwishobject                  |      1016 | SetupWishObject @ 7680                  | 0000  | –   | 349 | –   | EE   |
| setvisualrange                   |      1017 | SetVisualRange @ 3783                   | 0000  | –   | –   | 259 | –    |
| setworldmap                      |      1018 | SetWorldmap @ 7885                      | 0000  | –   | –   | –   | EE   |
| setzoomviewport                  |      1019 | SetZoomViewport @ 7932                  | 0000  | –   | –   | –   | EE   |
| sg                               |      1020 | SG @ 103                                | 0000  | –   | 307 | –   | All  |
| shout                            |      1021 | Shout @ 5168                            | 0000  | 106 | 106 | 106 | All  |
| sinisterpoof                     |      1022 | CreateVisualEffect @ 1986               | 0000  | –   | –   | –   | –    |
| smallwait                        |      1023 | SmallWait @ 1109                        | 0004  | 83  | 83  | 83  | All  |
| smallwaitrandom                  |      1024 | SmallWaitRandom @ 1124                  | 0204  | –   | –   | –   | –    |
| soundactivate                    |      1025 | SoundActivate @ 2059                    | 0000  | –   | 316 | –   | All  |
| spawnptactivate                  |      1026 | SpawnPtActivate @ 6479                  | 0000  | –   | 209 | –   | All  |
| spawnptdeactivate                |      1027 | SpawnPtDeactivate @ 6490                | 0000  | –   | 210 | –   | All  |
| spawnptspawn                     |      1028 | SpawnPtSpawn @ 6501                     | 0000  | –   | 211 | –   | All  |
| spell                            |      1029 | Spell @ 2690                            | 4204  | 31  | 31  | 31  | All  |
| spellcasteffect                  |      1030 | SpellCastEffect @ 7447                  | 0000  | –   | –   | –   | –    |
| spellhiteffectpoint              |      1031 | SpellHitEffectPoint @ 7561              | 0000  | –   | –   | –   | –    |
| spellhiteffectsprite             |      1032 | SpellHitEffectSprite @ 7509             | 0000  | –   | –   | –   | –    |
| spellnodec                       |      1033 | SpellNoDec @ 2703                       | 4204  | 191 | 191 | 191 | All  |
| spellpoint                       |      1034 | SpellPoint @ 2696                       | 4204  | 95  | 95  | 95  | All  |
| spellpointnodec                  |      1035 | SpellPointNoDec @ 2710                  | 4204  | 192 | 192 | 192 | All  |
| spellwait                        |      1036 | Spell @ 2690                            | 4204  | –   | –   | –   | –    |
| startcombatcounter               |      1037 | StartCombatCounter @ 1914               | 0000  | –   | 275 | –   | All  |
| startcutscene                    |      1038 | StartCutScene @ 851                     | 0000  | 120 | 120 | 120 | All  |
| startcutsceneex                  |      1039 | StartCutScene @ 851                     | 0000  | –   | –   | –   | –    |
| startcutscenemode                |      1040 | StartCutSceneMode @ 840                 | 0000  | 121 | 121 | 121 | All  |
| startdialog                      |      1041 | StartDialogue @ 2202                    | 0024  | 137 | 137 | 137 | All  |
| startdialoginterrupt             |      1042 | StartDialogueInterrupt @ 2313           | 0024  | –   | 266 | –   | All  |
| startdialogue                    |      1043 | StartDialogue @ 2202                    | 0024  | –   | 137 | –   | –    |
| startdialogueinterrupt           |      1044 | StartDialogueInterrupt @ 2313           | 0024  | –   | 266 | –   | –    |
| startdialognoname                |      1045 | StartDialogue @ 2202                    | 0024  | –   | 334 | –   | EE   |
| startdialognoset                 |      1046 | StartDialogueNoSet @ 2320               | 0024  | –   | 198 | –   | –    |
| startdialognosetinterrupt        |      1047 | StartDialogueNoSetInterrupt @ 2325      | 0024  | –   | 267 | –   | –    |
| startdialogoverride              |      1048 | StartDialogueOverride @ 2209            | 0024  | –   | 293 | –   | All  |
| startdialogoverrideinterrupt     |      1049 | StartDialogueOverrideInterrupt @ 2221   | 0024  | –   | 294 | –   | All  |
| startdialoguenoname              |      1050 | StartDialogue @ 2202                    | 0024  | –   | –   | –   | –    |
| startdialoguenoset               |      1051 | StartDialogueNoSet @ 2320               | 0024  | 198 | 198 | 198 | All  |
| startdialoguenosetinterrupt      |      1052 | StartDialogueNoSetInterrupt @ 2325      | 0024  | –   | 267 | –   | All  |
| startdialogueoverride            |      1053 | StartDialogueOverride @ 2209            | 0024  | –   | –   | –   | –    |
| startdialogueoverrideinterrupt   |      1054 | StartDialogueOverrideInterrupt @ 2221   | 0024  | –   | –   | –   | –    |
| startmovie                       |      1055 | StartMovie @ 3673                       | 0004  | 167 | 167 | 167 | All  |
| startmusic                       |      1056 | StartMusic @ 1884                       | 0000  | 187 | 187 | 187 | All  |
| startrainnow                     |      1057 | StartRainNow @ 5938                     | 0000  | –   | 344 | –   | EE   |
| startrandomtimer                 |      1058 | StartRandomTimer @ 132                  | 0000  | –   | –   | 232 | EE   |
| startsong                        |      1059 | StartSong @ 1861                        | 0000  | –   | –   | –   | –    |
| startstore                       |      1060 | StartStore @ 5456                       | 0000  | 150 | 150 | 150 | All  |
| starttimer                       |      1061 | StartTimer @ 127                        | 0000  | 61  | 61  | 61  | All  |
| stateoverrideflag                |      1062 | StateOverrideFlag @ 7719                | 0000  | –   | 313 | –   | All  |
| stateoverridetime                |      1063 | StateOverrideTime @ 7724                | 0000  | –   | 312 | –   | All  |
| staticpalette                    |      1064 | StaticPalette @ 2107                    | 0000  | –   | 341 | –   | EE   |
| staticsequence                   |      1065 | PlaySequence @ 2169                     | 0000  | –   | 340 | –   | EE   |
| staticstart                      |      1066 | StaticStart @ 2087                      | 0000  | –   | 213 | –   | All  |
| staticstop                       |      1067 | StaticStop @ 2097                       | 0000  | –   | 214 | –   | All  |
| stopjoinrequests                 |      1068 | NoAction @ 98                           | 0000  | –   | –   | 271 | –    |
| stickysinisterpoof               |      1069 | CreateVisualEffectObjectSticky @ 1972   | 0000  | –   | –   | –   | –    |
| stopmoving                       |      1070 | StopMoving @ 4961                       | 0000  | –   | –   | –   | –    |
| storepartylocations              |      1071 | StorePartyLocation @ 1525               | 0000  | –   | 236 | –   | All  |
| storezoomlevel                   |      1072 | StoreZoomLevel @ 7957                   | 0000  | –   | –   | –   | EE   |
| swing                            |      1073 | Swing @ 3351                            | 0200  | 38  | 38  | 38  | All  |
| swingonce                        |      1074 | SwingOnce @ 3362                        | 0200  | –   | 339 | –   | EE   |

## T

| Name                  | Link line | Handler @ line               | Flags | BG1 | BG2 | IWD | Base |
| --------------------- | --------: | ---------------------------- | ----- | --- | --- | --- | ---- |
| transferinventory     |       810 | MoveInventory @ 4657         | 0000  | –   | –   | –   | –    |
| takecreatureitems     |      1075 | TakeCreatureItems @ 4371     | 0000  | –   | –   | –   | EE   |
| takeitemlist          |      1076 | TakeItemList @ 4820          | 0000  | –   | –   | –   | –    |
| takeitemlistparty     |      1077 | TakeItemListParty @ 4837     | 0000  | –   | 220 | –   | All  |
| takeitemlistpartynum  |      1078 | TakeItemListPartyNum @ 4854  | 0000  | –   | 226 | –   | All  |
| takeitemreplace       |      1079 | TakeItemReplace @ 4348       | 0000  | –   | 278 | –   | All  |
| takeobjectgoldglobal  |      1080 | TakeObjectGoldGlobal @ 2925  | 0000  | –   | –   | –   | EE   |
| takepartygold         |      1081 | TakePartyGold @ 2911         | 0000  | 117 | 117 | 117 | All  |
| takepartyitem         |      1082 | TakePartyItem @ 4165         | 0000  | 116 | 116 | 116 | All  |
| takepartyitemall      |      1083 | TakePartyItemAll @ 4204      | 0000  | 188 | 188 | 188 | All  |
| takepartyitemnum      |      1084 | TakePartyItemNum @ 4177      | 0000  | 204 | 204 | –   | All  |
| takepartyitemrange    |      1085 | TakePartyItemRange @ 4192    | 0000  | 193 | 193 | 193 | All  |
| teleportparty         |      1086 | TeleportParty @ 646          | 0000  | –   | –   | –   | –    |
| textscreen            |      1087 | TextScreen @ 3701            | 0000  | –   | 199 | 199 | All  |
| timedmovetopoint      |      1088 | TimedMoveToPoint @ 1275      | 0204  | –   | –   | 261 | –    |
| tomsstringdisplayer   |      1089 | DisplayMessage @ 1650        | 0000  | –   | –   | 266 | –    |
| transformitem         |      1090 | TransformItem @ 7314         | 0000  | –   | –   | –   | EE   |
| transformitemall      |      1091 | TransformItemAll @ 7333      | 0000  | –   | –   | –   | –    |
| transformpartyitem    |      1092 | TransformPartyItem @ 7323    | 0000  | –   | –   | –   | –    |
| transformpartyitemall |      1093 | TransformPartyItemAll @ 7342 | 0000  | –   | –   | –   | –    |
| triggeractivation     |      1094 | TriggerActivation @ 535      | 0000  | 177 | 177 | 177 | All  |
| triggerwalkto         |      1095 | TriggerWalkTo @ 1473         | 0204  | –   | 329 | –   | EE   |
| turn                  |      1096 | Turn @ 6088                  | 0000  | 33  | 33  | 33  | All  |
| turnamt               |      1097 | TurnAMT @ 6105               | 0004  | –   | –   | 277 | –    |

## U

| Name               | Link line | Handler @ line      | Flags | BG1 | BG2 | IWD | Base |
| ------------------ | --------: | ------------------- | ----- | --- | --- | --- | ---- |
| undoexplore        |      1098 | UndoExplore @ 5439  | 0000  | 64  | 64  | 64  | All  |
| unhide             |      1099 | Unhide @ 6075       | 0000  | –   | –   | –   | –    |
| unhidegui          |      1100 | UnhideGUI @ 2017    | 0000  | –   | 287 | 274 | All  |
| unloadarea         |      1101 | UnloadArea @ 4028   | 0000  | –   | –   | –   | –    |
| unlock             |      1102 | Unlock @ 2372       | 0000  | 196 | 196 | 196 | All  |
| unlockscroll       |      1103 | UnlockScroll @ 2038 | 0000  | 136 | 136 | 136 | All  |
| unmakeglobal       |      1104 | UnMakeGlobal @ 2852 | 0000  | –   | –   | –   | –    |
| usecontainer       |      1105 | UseContainer @ 5827 | 0004  | 112 | 112 | 112 | All  |
| usedoor            |      1106 | UseDoor @ 6606      | 0004  | 142 | 142 | 142 | All  |
| useitem            |      1107 | UseItem @ 6848      | 0004  | 34  | 34  | 34  | All  |
| useitemability     |      1108 | UseItem @ 6848      | 0004  | –   | –   | –   | –    |
| useitempoint       |      1109 | UseItemPoint @ 6951 | 0004  | 97  | 97  | 97  | All  |
| useitempointslot   |      1110 | UseItemPoint @ 6951 | 0004  | 97  | 97  | 97  | –    |
| useitemslot        |      1111 | UseItem @ 6848      | 0004  | 34  | 34  | 34  | –    |
| useitemslotability |      1112 | UseItem @ 6848      | 0004  | –   | 34  | –   | –    |

## V

| Name               | Link line | Handler @ line           | Flags | BG1 | BG2 | IWD | Base |
| ------------------ | --------: | ------------------------ | ----- | --- | --- | --- | ---- |
| vequip             |      1113 | SetArmourLevel @ 5748    | 0000  | 69  | 69  | 69  | All  |
| verbalconstant     |      1114 | VerbalConstant @ 969     | 0000  | 132 | 132 | 132 | All  |
| verbalconstanthead |      1115 | VerbalConstantHead @ 960 | 0000  | –   | 271 | –   | All  |

## W

| Name          | Link line | Handler @ line       | Flags | BG1 | BG2 | IWD       | Base |
| ------------- | --------: | -------------------- | ----- | --- | --- | --------- | ---- |
| wait          |      1116 | Wait @ 1076          | 0004  | 63  | 63  | 63        | All  |
| waitanimation |      1117 | WaitAnimation @ 2137 | 0004  | –   | –   | –         | –    |
| waitrandom    |      1118 | WaitRandom @ 1054    | 0204  | –   | –   | 219 / 231 | EE   |
| waitsync      |      1119 | WaitSync @ 1093      | 0004  | –   | –   | –         | EE   |
| weather       |      1120 | Weather @ 5943       | 0000  | 67  | 67  | 67        | All  |

## X

| Name       | Link line | Handler @ line    | Flags | BG1 | BG2 | IWD | Base |
| ---------- | --------: | ----------------- | ----- | --- | --- | --- | ---- |
| xequipitem |      1121 | XEquipItem @ 4405 | 0000  | –   | –   | –   | EE   |

## Z

| Name     | Link line | Handler @ line  | Flags | BG1 | BG2 | IWD | Base |
| -------- | --------: | --------------- | ----- | --- | --- | --- | ---- |
| zoomlock |      1122 | ZoomLock @ 7922 | 0000  | –   | –   | –   | EE   |
