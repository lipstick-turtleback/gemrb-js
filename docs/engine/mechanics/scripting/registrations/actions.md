# Action registrations

[Oracle registration check](../../../../tests/scripting/registrations/actions.test.js) · [Specification](../../index.md) · [Linking algorithm](../registrations.md) · [Action execution](../action-queue.md)

Find the script spelling in the first column. The next two columns locate the registration in GemRB core/GameScript/GameScript.cpp and the handler definition in core/GameScript/Actions.cpp. Numbers following @ are source lines. A dash in the handler column means a null function pointer. The table is not hand-maintained prose: [the registration check](../../../../tests/scripting/registrations/actions.test.js) re-parses `GameScript.cpp`'s `actionnames[]`, the handler bodies in `Actions.cpp`, `GameScript.h`'s flag macros and the IESDP action files behind the classic columns, then fails on any renamed, inserted, removed or renumbered action row, on a handler that moved, on a flags cell that is not the static bit expression, and on a classic cell whose IESDP entry carries another number or name. Use these source lines to find the implementation. File opcodes come from IDS.

Classic columns give IESDP numeric matches by name for BG1 TotS, BG2 ToB and IWD TotL. A dash means no exact match in the sampled source. Base lists installations where this specific registration wins at least one linked slot before GemRB overrides. **All** includes the BG2 demo and all three EEs. **EE** covers all three EEs. D = demo, B = BG:EE, S = BG2:EE and I = IWD:EE. A dash there can reflect a different alias, an unbound name or a null entry. See [coverage and limitations](../registrations.md#coverage-and-limitations).

Flags are static hexadecimal AF bits before prototype and IDS additions. See [flag decoding](../action-queue.md#opcode-and-instance-flags) and [linked examples](../action-queue.md#installed-action-metadata).

[A](#a) · [B](#b) · [C](#c) · [D](#d) · [E](#e) · [F](#f) · [G](#g) · [H](#h) · [I](#i) · [J](#j) · [K](#k) · [L](#l) · [M](#m) · [N](#n) · [O](#o) · [P](#p) · [Q](#q) · [R](#r) · [S](#s) · [T](#t) · [U](#u) · [V](#v) · [W](#w) · [X](#x) · [Z](#z)

## A

| Name                     | Link line | Handler @ line                  | Flags | BG1 | BG2 | IWD | Base |
| ------------------------ | --------: | ------------------------------- | ----- | --- | --- | --- | ---- |
| actionoverride           |       488 | NoAction @ 98                   | 0080  | 1   | 1   | 1   | All  |
| activate                 |       489 | Activate @ 2764                 | 0000  | 126 | 126 | 126 | All  |
| activateportalcursor     |       490 | ActivatePortalCursor @ 6642     | 0000  | –   | –   | –   | –    |
| addareaflag              |       491 | AddAreaFlag @ 66                | 0000  | –   | 332 | –   | EE   |
| addareatype              |       492 | AddAreaType @ 86                | 0000  | –   | 330 | –   | EE   |
| addexperienceparty       |       493 | AddExperienceParty @ 2988       | 0000  | 164 | 164 | 164 | All  |
| addexperiencepartycr     |       494 | AddExperiencePartyCR @ 2995     | 0000  | –   | –   | –   | –    |
| addexperiencepartyglobal |       495 | AddExperiencePartyGlobal @ 3000 | 0000  | 165 | 165 | 165 | All  |
| addfamiliar              |       496 | AddFamiliar @ 193               | 0000  | –   | 216 | –   | All  |
| addfeat                  |       497 | AddFeat @ 6977                  | 0000  | –   | –   | –   | –    |
| addglobals               |       498 | AddGlobals @ 3410               | 0000  | –   | 255 | –   | All  |
| addhp                    |       499 | AddHP @ 485                     | 0000  | –   | –   | –   | –    |
| addjournalentry          |       500 | AddJournalEntry @ 3853          | 0000  | 173 | 173 | 173 | All  |
| addkit                   |       501 | AddKit @ 7033                   | 0000  | –   | 274 | –   | All  |
| addmapnote               |       502 | AddMapnote @ 5185               | 0000  | –   | 308 | –   | All  |
| addmapnotecolor          |       503 | AddMapnote @ 5185               | 0000  | –   | –   | –   | –    |
| addpartyexperience       |       504 | AddExperienceParty @ 2988       | 0000  | –   | –   | –   | –    |
| addspecialability        |       505 | AddSpecialAbility @ 5441        | 0000  | –   | 279 | –   | All  |
| addsuperkit              |       506 | AddSuperKit @ 7047              | 0000  | –   | 289 | –   | All  |
| addstoreitem             |       507 | AddStoreItem @ 7816             | 0000  | –   | –   | –   | EE   |
| addwaypoint              |       508 | AddWayPoint @ 1188              | 0004  | 2   | 2   | 2   | All  |
| addworldmapareaflag      |       509 | AddWorldmapAreaFlag @ 5113      | 0000  | –   | –   | –   | EE   |
| addxp2da                 |       510 | AddXP2DA @ 2966                 | 0000  | –   | 327 | –   | EE   |
| addxpobject              |       511 | AddXPObject @ 2944              | 0000  | –   | 259 | –   | All  |
| addxpvar                 |       512 | AddXPVar @ 2971                 | 3000  | –   | –   | 238 | –    |
| addxpworth               |       513 | AddXPWorth @ 2976               | 0000  | –   | –   | –   | EE   |
| addxpworthonce           |       514 | AddXPWorth @ 2976               | 0000  | –   | –   | –   | –    |
| advancetime              |       515 | AdvanceTime @ 5496              | 0000  | –   | –   | –   | EE   |
| allowarearesting         |       516 | SetAreaRestFlag @ 55            | 0000  | –   | –   | –   | –    |
| ally                     |       517 | Ally @ 885                      | 0000  | –   | 242 | –   | All  |
| ambientactivate          |       518 | AmbientActivate @ 2068          | 0000  | –   | 301 | –   | All  |
| ankhegemerge             |       519 | AnkhegEmerge @ 3379             | 0200  | 128 | 128 | 128 | All  |
| ankheghide               |       520 | AnkhegHide @ 3391               | 0200  | 129 | 129 | 129 | All  |
| applydamage              |       521 | ApplyDamage @ 4943              | 0000  | –   | 298 | –   | All  |
| applydamagepercent       |       522 | ApplyDamagePercent @ 4958       | 0000  | –   | 306 | –   | All  |
| applyspell               |       523 | ApplySpell @ 6485               | 4000  | 160 | 160 | 160 | All  |
| applyspellpoint          |       524 | ApplySpellPoint @ 6508          | 0000  | –   | –   | –   | –    |
| attachtransitiontodoor   |       525 | AttachTransitionToDoor @ 6111   | 0000  | –   | 302 | –   | All  |
| attack                   |       526 | Attack @ 5295                   | 0204  | 3   | 3   | 3   | All  |
| attacknosound            |       527 | AttackNoSound @ 5251            | 0204  | 98  | 98  | 98  | All  |
| attackoneround           |       528 | AttackOneRound @ 5197           | 0204  | 105 | 105 | 105 | All  |
| attackreevaluate         |       529 | AttackReevaluate @ 5340         | 0204  | 134 | 134 | –   | All  |

## B

| Name            | Link line | Handler @ line         | Flags | BG1 | BG2 | IWD | Base |
| --------------- | --------: | ---------------------- | ----- | --- | --- | --- | ---- |
| backstab        |       530 | Attack @ 5295          | 0204  | 5   | 5   | 5   | All  |
| banterblockflag |       531 | BanterBlockFlag @ 7701 | 0000  | –   | 300 | –   | All  |
| banterblocktime |       532 | BanterBlockTime @ 7706 | 0000  | –   | 299 | –   | All  |
| bashdoor        |       533 | BashDoor @ 6594        | 0204  | 148 | 148 | 148 | All  |
| battlesong      |       534 | BattleSong @ 6015      | 0200  | –   | 296 | –   | All  |
| berserk         |       535 | Berserk @ 5038         | 0200  | 124 | 124 | 124 | All  |
| bitclear        |       536 | BitClear @ 3543        | 0008  | –   | –   | –   | EE   |
| bitglobal       |       537 | BitGlobal @ 3765       | 0008  | –   | –   | 247 | –    |
| bitset          |       538 | GlobalBOr @ 3503       | 0008  | –   | –   | –   | EE   |
| breakinstants   |       539 | BreakInstants @ 6531   | 0004  | 178 | 178 | 178 | All  |
| buystuff        |       540 | NoAction @ 98          | 0000  | –   | –   | –   | –    |

## C

| Name                                 | Link line | Handler @ line                             | Flags | BG1 | BG2 | IWD | Base |
| ------------------------------------ | --------: | ------------------------------------------ | ----- | --- | --- | --- | ---- |
| calllightning                        |       541 | Kill @ 4023                                | 0000  | 68  | 68  | 68  | All  |
| calm                                 |       542 | Calm @ 5081                                | 0000  | –   | 241 | –   | All  |
| changeaiscript                       |       543 | ChangeAIScript @ 897                       | 0000  | 60  | 60  | 60  | All  |
| changeaitype                         |       544 | ChangeAIType @ 7072                        | 0000  | 152 | 152 | 152 | All  |
| changealignment                      |       545 | ChangeAlignment @ 424                      | 0000  | 159 | 159 | 159 | All  |
| changeallegiance                     |       546 | ChangeEnemyAlly @ 211                      | 0000  | –   | –   | –   | –    |
| changeanimation                      |       547 | ChangeAnimation @ 6123                     | 0000  | 194 | 194 | 194 | All  |
| changeanimationnoeffect              |       548 | ChangeAnimationNoEffect @ 6132             | 0000  | –   | 219 | –   | All  |
| changeclass                          |       549 | ChangeClass @ 253                          | 0000  | 156 | 156 | 156 | All  |
| changecolor                          |       550 | ChangeColor @ 7018                         | 0000  | –   | –   | –   | –    |
| changecurrentscript                  |       551 | ChangeAIScript @ 897                       | 0040  | –   | –   | 252 | –    |
| changedestination                    |       552 | ChangeDestination @ 6688                   | 0000  | –   | –   | –   | –    |
| changedialog                         |       553 | ChangeDialogue @ 2188                      | 0000  | –   | –   | –   | –    |
| changedialogue                       |       554 | ChangeDialogue @ 2188                      | 0000  | –   | –   | –   | –    |
| changegender                         |       555 | ChangeGender @ 410                         | 0000  | 158 | 158 | 158 | All  |
| changegeneral                        |       556 | ChangeGeneral @ 225                        | 0000  | 154 | 154 | 154 | All  |
| changeenemyally                      |       557 | ChangeEnemyAlly @ 211                      | 0000  | 153 | 153 | 153 | All  |
| changefaction                        |       558 | SetFaction @ 438                           | 0000  | –   | –   | –   | –    |
| changerace                           |       559 | ChangeRace @ 239                           | 0000  | 155 | 155 | 155 | All  |
| changespecifics                      |       560 | ChangeSpecifics @ 282                      | 0000  | 157 | 157 | 157 | All  |
| changestat                           |       561 | ChangeStat @ 371                           | 0000  | –   | –   | 242 | EE   |
| changestatglobal                     |       562 | ChangeStatGlobal @ 393                     | 0000  | –   | –   | –   | –    |
| changestoremarkup                    |       563 | ChangeStoreMarkup @ 6408                   | 0000  | –   | –   | –   | EE   |
| changeteam                           |       564 | SetTeam @ 501                              | 0000  | –   | –   | –   | –    |
| changetilestate                      |       565 | ChangeTileState @ 2073                     | 0000  | 172 | 172 | 172 | All  |
| chunkcreature                        |       566 | ChunkCreature @ 7732                       | 0000  | –   | –   | –   | –    |
| clearactions                         |       567 | ClearActions @ 3641                        | 0000  | 133 | 133 | 133 | All  |
| clearallactions                      |       568 | ClearAllActions @ 3618                     | 0000  | 123 | 123 | 123 | All  |
| clearpartyeffects                    |       569 | ClearPartyEffects @ 5574                   | 0000  | –   | –   | 268 | –    |
| clearspriteeffects                   |       570 | ClearSpriteEffects @ 5585                  | 0000  | –   | –   | 270 | –    |
| clicklbuttonobject                   |       571 | ClickLButtonObject @ 7570                  | 0004  | 52  | 52  | 52  | All  |
| clicklbuttonpoint                    |       572 | ClickLButtonPoint @ 7581                   | 0004  | 51  | 51  | 51  | All  |
| clickrbuttonobject                   |       573 | ClickLButtonObject @ 7570                  | 0004  | 54  | 54  | 54  | All  |
| clickrbuttonpoint                    |       574 | ClickLButtonPoint @ 7581                   | 0004  | 53  | 53  | 53  | All  |
| closedoor                            |       575 | CloseDoor @ 2593                           | 0000  | 144 | 144 | 144 | All  |
| containerenable                      |       576 | ContainerEnable @ 2656                     | 0000  | –   | 253 | –   | All  |
| continue                             |       577 | Continue @ 1957                            | 0003  | 36  | 36  | 36  | All  |
| copygroundpilesto                    |       578 | CopyGroundPilesTo @ 5936                   | 0000  | –   | 264 | –   | All  |
| createcreature                       |       579 | CreateCreature @ 757                       | 0000  | 7   | 7   | 7   | All  |
| createcreaturecopypoint              |       580 | CreateCreatureCopyPoint @ 807              | 0000  | –   | 295 | –   | All  |
| createcreaturedoor                   |       581 | CreateCreatureDoor @ 763                   | 0000  | –   | 231 | –   | All  |
| createcreatureatfeet                 |       582 | CreateCreatureAtFeet @ 790                 | 0000  | –   | –   | –   | –    |
| createcreatureatlocation             |       583 | CreateCreatureAtLocation @ 1043            | 0000  | –   | 246 | –   | All  |
| createcreatureimpassable             |       584 | CreateCreatureImpassable @ 779             | 0000  | –   | 228 | –   | All  |
| createcreatureimpassableallowoverlap |       585 | CreateCreatureImpassableAllowOverlap @ 784 | 0000  | –   | 323 | –   | EE   |
| createcreatureobject                 |       586 | CreateCreatureObjectOffset @ 815           | 0000  | –   | 227 | –   | All  |
| createcreatureobjectcopy             |       587 | CreateCreatureObjectCopy @ 801             | 0000  | –   | 250 | –   | All  |
| createcreatureobjectcopyeffect       |       588 | CreateCreatureObjectCopy @ 801             | 0000  | –   | 250 | –   | –    |
| createcreatureobjectdoor             |       589 | CreateCreatureObjectDoor @ 771             | 0000  | –   | 232 | –   | All  |
| createcreatureobjectoffscreen        |       590 | CreateCreatureObjectOffScreen @ 820        | 0000  | –   | 233 | –   | All  |
| createcreatureobjectoffset           |       591 | CreateCreatureObjectOffset @ 815           | 0000  | –   | 252 | –   | All  |
| createcreatureoffscreen              |       592 | CreateCreatureOffScreen @ 795              | 0000  | –   | 238 | –   | All  |
| createitem                           |       593 | CreateItem @ 4209                          | 0000  | 82  | 82  | 82  | All  |
| createitemglobal                     |       594 | CreateItemNumGlobal @ 4261                 | 0000  | –   | 256 | –   | All  |
| createitemnumglobal                  |       595 | CreateItemNumGlobal @ 4261                 | 0000  | –   | 256 | –   | –    |
| createpartygold                      |       596 | CreatePartyGold @ 2879                     | 0000  | –   | –   | –   | –    |
| createvisualeffect                   |       597 | CreateVisualEffect @ 1986                  | 0000  | –   | 272 | –   | All  |
| createvisualeffectobject             |       598 | CreateVisualEffectObject @ 1962            | 0000  | –   | 273 | –   | All  |
| createvisualeffectobjectSticky       |       599 | CreateVisualEffectObjectSticky @ 1972      | 0000  | –   | –   | –   | –    |
| cutsceneid                           |       600 | CutSceneID @ 857                           | 0000  | 127 | 127 | 127 | All  |

## D

| Name                            | Link line | Handler @ line                         | Flags | BG1 | BG2 | IWD | Base |
| ------------------------------- | --------: | -------------------------------------- | ----- | --- | --- | --- | ---- |
| damage                          |       601 | Damage @ 4976                          | 0000  | –   | –   | –   | –    |
| daynight                        |       602 | DayNight @ 5505                        | 0000  | 66  | 66  | 66  | All  |
| deactivate                      |       603 | Deactivate @ 2790                      | 0000  | 125 | 125 | 125 | All  |
| deathmatchpositionarea          |       604 | –                                      | 0000  | –   | 304 | –   | –    |
| deathmatchpositionglobal        |       605 | –                                      | 0000  | –   | 303 | –   | –    |
| deathmatchpositionlocal         |       606 | –                                      | 0000  | –   | 305 | –   | –    |
| debug                           |       607 | Debug @ 3821                           | 0000  | –   | –   | 234 | –    |
| debugoutput                     |       608 | Debug @ 3821                           | 0000  | –   | –   | –   | –    |
| deletejournalentry              |       609 | RemoveJournalEntry @ 3866              | 0000  | –   | –   | 244 | –    |
| demoend                         |       610 | DemoEnd @ 4923                         | 0000  | –   | 309 | –   | All  |
| destroyalldestructableequipment |       611 | DestroyAllDestructableEquipment @ 3930 | 0000  | –   | 280 | –   | All  |
| destroyallequipment             |       612 | DestroyAllEquipment @ 3913             | 0000  | –   | 223 | –   | All  |
| destroyallfragileequipment      |       613 | DestroyAllDestructableEquipment @ 3930 | 0000  | –   | –   | –   | –    |
| destroygold                     |       614 | DestroyGold @ 3945                     | 0000  | –   | 260 | –   | All  |
| destroygroundpiles              |       615 | DestroyGroundPiles @ 7841              | 0000  | –   | –   | –   | EE   |
| destroyitem                     |       616 | DestroyItem @ 3921                     | 1000  | 169 | 169 | 169 | All  |
| destroypartygold                |       617 | DestroyPartyGold @ 2899                | 0000  | –   | –   | –   | –    |
| destroypartyitem                |       618 | DestroyPartyItem @ 3958                | 0000  | –   | –   | –   | –    |
| destroyself                     |       619 | DestroySelf @ 1991                     | 0000  | 111 | 111 | 111 | All  |
| detectsecretdoor                |       620 | DetectSecretDoor @ 2337                | 0000  | 201 | 201 | 201 | All  |
| dialog                          |       621 | Dialogue @ 2045                        | 0024  | 8   | 8   | 8   | –    |
| dialogforceinterrupt            |       622 | DialogueForceInterrupt @ 2050          | 0024  | –   | 265 | –   | –    |
| dialoginterrupt                 |       623 | DialogueInterrupt @ 6705               | 0020  | 179 | 179 | 179 | All  |
| dialogue                        |       624 | Dialogue @ 2045                        | 0024  | 8   | 8   | 8   | All  |
| dialogueforceinterrupt          |       625 | DialogueForceInterrupt @ 2050          | 0024  | –   | 265 | –   | All  |
| dialogueinterrupt               |       626 | DialogueInterrupt @ 6705               | 0020  | –   | 179 | –   | –    |
| disablefogdither                |       627 | DisableFogDither @ 7350                | 0000  | –   | –   | –   | –    |
| disablespritedither             |       628 | DisableSpriteDither @ 7360             | 0000  | –   | –   | –   | –    |
| displaymessage                  |       629 | DisplayMessage @ 1650                  | 0000  | –   | –   | –   | –    |
| displaystring                   |       630 | DisplayString @ 1750                   | 0000  | 151 | 151 | 151 | All  |
| displaystringhead               |       631 | DisplayStringHead @ 1656               | 0000  | –   | 269 | –   | All  |
| displaystringheadnolog          |       632 | DisplayStringHeadNoLog @ 1740          | 0000  | –   | –   | –   | EE   |
| displaystringheadowner          |       633 | DisplayStringHeadOwner @ 1683          | 0000  | –   | 292 | –   | All  |
| displaystringheaddead           |       634 | DisplayStringHead @ 1656               | 0000  | –   | 342 | –   | EE   |
| displaystringnoname             |       635 | DisplayStringNoName @ 1624             | 0000  | –   | 262 | –   | All  |
| displaystringnonamedlg          |       636 | DisplayStringNoName @ 1624             | 0000  | –   | –   | –   | EE   |
| displaystringnonamehead         |       637 | DisplayStringNoNameHead @ 1640         | 0000  | –   | 346 | –   | EE   |
| displaystringpoint              |       638 | FloatMessageFixed @ 1706               | 0000  | –   | –   | –   | EE   |
| displaystringpointlog           |       639 | FloatMessageFixed @ 1706               | 0000  | –   | –   | –   | EE   |
| displaystringwait               |       640 | DisplayStringWait @ 1767               | 0004  | –   | 311 | –   | All  |
| doubleclicklbuttonobject        |       641 | DoubleClickLButtonObject @ 7604        | 0004  | 56  | 56  | 56  | All  |
| doubleclicklbuttonpoint         |       642 | DoubleClickLButtonPoint @ 7616         | 0004  | 55  | 55  | 55  | All  |
| doubleclickrbuttonobject        |       643 | DoubleClickLButtonObject @ 7604        | 0004  | 58  | 58  | 58  | All  |
| doubleclickrbuttonpoint         |       644 | DoubleClickLButtonPoint @ 7616         | 0004  | 57  | 57  | 57  | All  |
| dropinventory                   |       645 | DropInventory @ 4543                   | 0000  | 119 | 119 | 119 | All  |
| dropinventoryex                 |       646 | DropInventoryEX @ 4555                 | 0000  | –   | –   | 251 | –    |
| dropinventoryexexclude          |       647 | DropInventoryEX @ 4555                 | 0000  | –   | –   | 278 | –    |
| dropitem                        |       648 | DropItem @ 4512                        | 0004  | 9   | 9   | 9   | All  |

## E

| Name                   | Link line | Handler @ line                | Flags | BG1 | BG2 | IWD | Base |
| ---------------------- | --------: | ----------------------------- | ----- | --- | --- | --- | ---- |
| enablefogdither        |       649 | EnableFogDither @ 7345        | 0000  | –   | –   | –   | –    |
| enableportaltravel     |       650 | EnablePortalTravel @ 6665     | 0000  | –   | –   | –   | –    |
| enablespritedither     |       651 | EnableSpriteDither @ 7355     | 0000  | –   | –   | –   | –    |
| endcredits             |       652 | EndCredits @ 4877             | 0000  | 186 | 186 | 186 | All  |
| endcutscenemode        |       653 | EndCutSceneMode @ 845         | 0000  | 122 | 122 | 122 | All  |
| endgame                |       654 | QuitGame @ 4912               | 0000  | –   | –   | –   | –    |
| enemy                  |       655 | Enemy @ 874                   | 0000  | 10  | 10  | 10  | All  |
| equipitem              |       656 | EquipItem @ 4466              | 0000  | 11  | 11  | 11  | All  |
| equipmostdamagingmelee |       657 | EquipMostDamagingMelee @ 6718 | 0000  | 149 | 149 | 149 | All  |
| equipranged            |       658 | EquipRanged @ 6727            | 0000  | 174 | 174 | 174 | All  |
| equipweapon            |       659 | EquipWeapon @ 6737            | 0000  | –   | –   | –   | –    |
| erasejournalentry      |       660 | RemoveJournalEntry @ 3866     | 0000  | –   | 263 | –   | All  |
| escapearea             |       661 | EscapeArea @ 6235             | 0004  | 108 | 108 | 108 | All  |
| escapeareadestroy      |       662 | EscapeAreaDestroy @ 6284      | 0004  | 176 | 176 | 176 | All  |
| escapeareamove         |       663 | EscapeArea @ 6235             | 0004  | –   | 108 | 108 | –    |
| escapeareanosee        |       664 | EscapeAreaNoSee @ 6260        | 0004  | –   | 276 | –   | All  |
| escapeareaobject       |       665 | EscapeAreaObject @ 6302       | 0004  | –   | 277 | –   | All  |
| escapeareaobjectnosee  |       666 | EscapeAreaObjectNoSee @ 6332  | 0004  | –   | –   | –   | –    |
| exitpocketplane        |       667 | ExitPocketPlane @ 663         | 0000  | –   | 326 | –   | EE   |
| expansionendcredits    |       668 | ExpansionEndCredits @ 4889    | 0000  | –   | –   | 265 | –    |
| explore                |       669 | Explore @ 5406                | 0000  | 65  | 65  | 65  | All  |
| exploremapchunk        |       670 | ExploreMapChunk @ 5416        | 0000  | –   | –   | –   | –    |
| exportparty            |       671 | ExportParty @ 6182            | 0000  | –   | –   | 267 | EE   |

## F

| Name                      | Link line | Handler @ line               | Flags | BG1 | BG2 | IWD | Base |
| ------------------------- | --------: | ---------------------------- | ----- | --- | --- | --- | ---- |
| face                      |       672 | Face @ 1800                  | 0204  | 84  | 84  | 84  | All  |
| faceobject                |       673 | FaceObject @ 1821            | 0004  | –   | 229 | 229 | All  |
| facesavedlocation         |       674 | FaceSavedLocation @ 1838     | 0004  | –   | –   | –   | –    |
| fadefromblack             |       675 | FadeFromColor @ 568          | 0000  | –   | –   | –   | –    |
| fadefromcolor             |       676 | FadeFromColor @ 568          | 0000  | 203 | 203 | 203 | All  |
| fadetoandfromcolor        |       677 | FadeToAndFromColor @ 574     | 0000  | –   | –   | 253 | –    |
| fadetoblack               |       678 | FadeToColor @ 562            | 0000  | –   | –   | –   | –    |
| fadetocolor               |       679 | FadeToColor @ 562            | 0000  | 202 | 202 | 202 | All  |
| fakeeffectexpirycheck     |       680 | FakeEffectExpiryCheck @ 6766 | 0000  | –   | 322 | –   | EE   |
| fillslot                  |       681 | FillSlot @ 4437              | 0000  | –   | 258 | –   | All  |
| finalsave                 |       682 | SaveGame @ 6194              | 0000  | 190 | –   | 190 | –    |
| findtraps                 |       683 | FindTraps @ 6024             | 0000  | 13  | 13  | 13  | All  |
| fixengineroom             |       684 | FixEngineRoom @ 5899         | 0000  | –   | –   | –   | –    |
| floatmessage              |       685 | DisplayStringHead @ 1656     | 0000  | –   | –   | 241 | –    |
| floatmessagefixed         |       686 | FloatMessageFixed @ 1706     | 0000  | –   | –   | –   | –    |
| floatmessagefixedrnd      |       687 | FloatMessageFixedRnd @ 1712  | 0000  | –   | –   | –   | –    |
| floatmessagernd           |       688 | FloatMessageRnd @ 1724       | 0000  | –   | –   | –   | –    |
| floatrebus                |       689 | FloatRebus @ 7365            | 0000  | –   | –   | –   | –    |
| follow                    |       690 | Follow @ 7130                | 0200  | 89  | 89  | 89  | All  |
| followcreature            |       691 | FollowCreature @ 7141        | 0204  | –   | –   | –   | –    |
| followobjectformation     |       692 | FollowObjectFormation @ 7229 | 0204  | 215 | 215 | –   | All  |
| forceaiscript             |       693 | ForceAIScript @ 906          | 0000  | –   | –   | –   | –    |
| forceattack               |       694 | ForceAttack @ 5318           | 0000  | –   | –   | –   | –    |
| forcefacing               |       695 | ForceFacing @ 1788           | 0000  | –   | –   | –   | –    |
| forcehide                 |       696 | ForceHide @ 3181             | 0000  | –   | –   | 257 | –    |
| forceleavearealua         |       697 | ForceLeaveAreaLUA @ 3194     | 0000  | –   | –   | –   | –    |
| forcemarkedspell          |       698 | ForceMarkedSpell @ 5678      | 0000  | –   | –   | –   | –    |
| forcerandomencounter      |       699 | ForceRandomEncounter @ 7795  | 0000  | –   | –   | –   | EE   |
| forcerandomencounterentry |       700 | ForceRandomEncounter @ 7795  | 0000  | –   | –   | –   | –    |
| forcespell                |       701 | ForceSpell @ 2719            | 4204  | 113 | 113 | 113 | All  |
| forcespellres             |       702 | ForceSpell @ 2719            | 4204  | 113 | 113 | –   | –    |
| forcespellresnofeedback   |       703 | ForceSpell @ 2719            | 4204  | –   | –   | –   | –    |
| forcespellpoint           |       704 | ForceSpellPoint @ 2731       | 4204  | 114 | 114 | 114 | All  |
| forcespellpointres        |       705 | ForceSpellPoint @ 2731       | 4204  | 114 | 114 | –   | –    |
| forcespellpointrange      |       706 | ForceSpellPointRange @ 2736  | 0204  | –   | 319 | –   | All  |
| forcespellpointrangeres   |       707 | ForceSpellPointRange @ 2736  | 0204  | –   | 319 | –   | –    |
| forcespellrange           |       708 | ForceSpellRange @ 2724       | 0204  | –   | 318 | –   | All  |
| forcespellrangeres        |       709 | ForceSpellRange @ 2724       | 0204  | –   | 318 | –   | –    |
| forceusecontainer         |       710 | ForceUseContainer @ 5865     | 0004  | –   | –   | –   | –    |
| formation                 |       711 | Formation @ 7260             | 0004  | 47  | 47  | 47  | All  |
| fullheal                  |       712 | FullHeal @ 4060              | 0000  | –   | –   | –   | –    |
| fullhealex                |       713 | FullHeal @ 4060              | 0000  | –   | –   | –   | –    |

## G

| Name                  | Link line | Handler @ line               | Flags | BG1 | BG2 | IWD | Base |
| --------------------- | --------: | ---------------------------- | ----- | --- | --- | --- | ---- |
| gameover              |       714 | QuitGame @ 4912              | 0000  | –   | –   | –   | EE   |
| generatemodronmaze    |       715 | GenerateMaze @ 5894          | 0000  | –   | –   | –   | –    |
| generatepartymember   |       716 | GeneratePartyMember @ 7325   | 0000  | –   | –   | –   | –    |
| getitem               |       717 | GetItem @ 4141               | 0000  | 14  | 14  | 14  | All  |
| getstat               |       718 | GetStat @ 6519               | 0000  | –   | –   | –   | –    |
| giveexperience        |       719 | AddXPObject @ 2944           | 0000  | –   | –   | –   | –    |
| givegoldforce         |       720 | CreatePartyGold @ 2879       | 0000  | 171 | 171 | 171 | All  |
| giveitem              |       721 | GiveItem @ 4200              | 0000  | 15  | 15  | 15  | All  |
| giveitemcreate        |       722 | CreateItem @ 4209            | 0000  | 140 | 140 | 140 | All  |
| giveobjectgoldglobal  |       723 | GiveObjectGoldGlobal @ 2933  | 0000  | –   | –   | –   | EE   |
| giveorder             |       724 | GiveOrder @ 5175             | 0000  | 16  | 16  | 16  | All  |
| givepartyallequipment |       725 | GivePartyAllEquipment @ 4577 | 0000  | –   | 224 | –   | All  |
| givepartygold         |       726 | GivePartyGold @ 2884         | 0000  | 118 | 118 | 118 | All  |
| givepartygoldglobal   |       727 | GivePartyGoldGlobal @ 2864   | 0000  | 141 | 141 | 141 | All  |
| globaladdglobal       |       728 | GlobalAddGlobal @ 3418       | 0008  | –   | –   | –   | –    |
| globalandglobal       |       729 | GlobalAndGlobal @ 3458       | 0008  | –   | –   | –   | –    |
| globalband            |       730 | GlobalBAnd @ 3511            | 0008  | –   | –   | –   | –    |
| globalbandglobal      |       731 | GlobalBAndGlobal @ 3485      | 0008  | –   | –   | –   | –    |
| globalbitglobal       |       732 | GlobalBitGlobal @ 3772       | 0008  | –   | –   | 248 | –    |
| globalbor             |       733 | GlobalBOr @ 3503             | 0008  | –   | –   | –   | –    |
| globalborglobal       |       734 | GlobalBOrGlobal @ 3476       | 0008  | –   | –   | –   | –    |
| globalmax             |       735 | GlobalMax @ 3527             | 0008  | –   | –   | –   | –    |
| globalmaxglobal       |       736 | GlobalMaxGlobal @ 3577       | 0008  | –   | –   | –   | –    |
| globalmin             |       737 | GlobalMin @ 3535             | 0008  | –   | –   | –   | –    |
| globalminglobal       |       738 | GlobalMinGlobal @ 3586       | 0008  | –   | –   | –   | –    |
| globalorglobal        |       739 | GlobalOrGlobal @ 3467        | 0008  | –   | –   | –   | –    |
| globalset             |       740 | SetGlobal @ 108              | 0008  | –   | –   | –   | –    |
| globalsetglobal       |       741 | GlobalSetGlobal @ 3403       | 0008  | –   | –   | –   | –    |
| globalshl             |       742 | GlobalShL @ 3551             | 0008  | –   | –   | –   | –    |
| globalshlglobal       |       743 | GlobalShLGlobal @ 3595       | 0008  | –   | –   | –   | –    |
| globalshout           |       744 | GlobalShout @ 5152           | 0000  | –   | 212 | 212 | All  |
| globalshr             |       745 | GlobalShR @ 3564             | 0008  | –   | –   | –   | –    |
| globalshrglobal       |       746 | GlobalShRGlobal @ 3606       | 0008  | –   | –   | –   | –    |
| globalsubglobal       |       747 | GlobalSubGlobal @ 3449       | 0008  | –   | –   | –   | –    |
| globalxor             |       748 | GlobalXor @ 3519             | 0008  | –   | –   | –   | –    |
| globalxorglobal       |       749 | GlobalXorGlobal @ 3494       | 0008  | –   | –   | –   | –    |
| gotostartscreen       |       750 | QuitGame @ 4912              | 0000  | –   | 325 | –   | EE   |
| groupattack           |       751 | GroupAttack @ 5391           | 0000  | 94  | 94  | 94  | All  |

## H

| Name          | Link line | Handler @ line       | Flags | BG1 | BG2 | IWD | Base |
| ------------- | --------: | -------------------- | ----- | --- | --- | --- | ---- |
| help          |       752 | Help @ 5164          | 0000  | 17  | 17  | 17  | All  |
| hide          |       753 | Hide @ 6033          | 0000  | 18  | 18  | 18  | All  |
| hideareaonmap |       754 | HideAreaOnMap @ 5103 | 0000  | –   | 251 | –   | All  |
| hidecreature  |       755 | HideCreature @ 3155  | 0000  | –   | –   | 233 | –    |
| hidegui       |       756 | HideGUI @ 2020       | 0000  | –   | 286 | 273 | All  |

## I

| Name                      | Link line | Handler @ line                   | Flags | BG1 | BG2 | IWD | Base |
| ------------------------- | --------: | -------------------------------- | ----- | --- | --- | --- | ---- |
| incinternal               |       757 | IncInternal @ 3886               | 0000  | –   | –   | –   | –    |
| incrementinternal         |       758 | IncInternal @ 3886               | 0000  | –   | –   | 240 | –    |
| incmoraleai               |       759 | IncMoraleAI @ 3017               | 0000  | –   | 222 | –   | All  |
| incrementchapter          |       760 | IncrementChapter @ 3710          | 0000  | 161 | 161 | 161 | All  |
| incrementextraproficiency |       761 | IncrementExtraProficiency @ 3842 | 0000  | –   | –   | –   | –    |
| incrementglobal           |       762 | IncrementGlobal @ 3428           | 0008  | 109 | 109 | 109 | All  |
| incrementglobalonce       |       763 | IncrementGlobalOnce @ 3437       | 0008  | –   | –   | 243 | EE   |
| incrementglobalonceex     |       764 | IncrementGlobalOnce @ 3437       | 0000  | –   | –   | –   | –    |
| incrementkillstat         |       765 | IncrementKillStat @ 7386         | 0000  | –   | –   | –   | –    |
| incrementproficiency      |       766 | IncrementProficiency @ 3827      | 0000  | –   | –   | –   | –    |
| interact                  |       767 | Interact @ 2331                  | 0000  | 168 | 168 | 168 | All  |

## J

| Name                | Link line | Handler @ line            | Flags | BG1 | BG2 | IWD | Base |
| ------------------- | --------: | ------------------------- | ----- | --- | --- | --- | ---- |
| joinparty           |       768 | JoinParty @ 3097          | 0000  | 19  | 19  | 19  | All  |
| joinpartyoverride   |       769 | JoinParty @ 3097          | 0000  | –   | –   | –   | EE   |
| journalentrydone    |       770 | SetQuestDone @ 3858       | 0000  | –   | –   | 245 | –    |
| jumptoobject        |       771 | JumpToObject @ 625        | 0000  | –   | –   | –   | EE   |
| jumptopoint         |       772 | JumpToPoint @ 581         | 0000  | 48  | 48  | 48  | All  |
| jumptopointinstant  |       773 | JumpToPointInstant @ 598  | 0000  | –   | –   | 260 | –    |
| jumptosavedlocation |       774 | JumpToSavedLocation @ 610 | 0000  | –   | –   | –   | –    |

## K

| Name             | Link line | Handler @ line          | Flags | BG1 | BG2 | IWD | Base |
| ---------------- | --------: | ----------------------- | ----- | --- | --- | --- | ---- |
| kill             |       775 | Kill @ 4023             | 0000  | 131 | 131 | 131 | All  |
| killfloatmessage |       776 | KillFloatMessage @ 1673 | 0000  | –   | –   | –   | –    |

## L

| Name                   | Link line | Handler @ line                | Flags | BG1 | BG2 | IWD | Base |
| ---------------------- | --------: | ----------------------------- | ----- | --- | --- | --- | ---- |
| layhands               |       777 | NoAction @ 98                 | 0000  | 20  | 20  | 20  | All  |
| leader                 |       778 | Leader @ 7118                 | 0200  | 88  | 88  | 88  | All  |
| leavearea              |       779 | LeaveAreaLUA @ 3216           | 0000  | 91  | 91  | 91  | All  |
| leavearealua           |       780 | LeaveAreaLUA @ 3216           | 0000  | 110 | 110 | 110 | All  |
| leavearealuaentry      |       781 | LeaveAreaLUAEntry @ 3237      | 0004  | –   | 350 | –   | EE   |
| leavearealuapanic      |       782 | LeaveAreaLUAPanic @ 3263      | 0000  | 189 | 189 | 189 | All  |
| leavearealuapanicentry |       783 | LeaveAreaLUAPanicEntry @ 3273 | 0000  | –   | 351 | –   | EE   |
| leaveparty             |       784 | LeaveParty @ 3142             | 0000  | 21  | 21  | 21  | All  |
| lock                   |       785 | Lock @ 2351                   | 0000  | 195 | 195 | 195 | All  |
| lockscroll             |       786 | LockScroll @ 2026             | 0000  | 135 | 135 | 135 | All  |
| log                    |       787 | Debug @ 3821                  | 0000  | –   | –   | 246 | –    |
| losegame               |       788 | QuitGame @ 4912               | 0000  | –   | –   | –   | –    |

## M

| Name                      | Link line | Handler @ line                  | Flags | BG1 | BG2 | IWD | Base |
| ------------------------- | --------: | ------------------------------- | ----- | --- | --- | --- | ---- |
| makeglobal                |       789 | MakeGlobal @ 2817               | 0000  | –   | 336 | –   | EE   |
| makeglobaloverride        |       790 | MakeGlobalOverride @ 2827       | 0000  | –   | –   | –   | EE   |
| makeunselectable          |       791 | MakeUnselectable @ 3802         | 0000  | 182 | 182 | 182 | All  |
| markobject                |       792 | MarkObject @ 5596               | 0000  | –   | –   | –   | –    |
| markspellandobject        |       793 | MarkSpellAndObject @ 5611       | 0000  | –   | –   | –   | –    |
| moraledec                 |       794 | MoraleDec @ 3065                | 0000  | 104 | 104 | 104 | All  |
| moraleinc                 |       795 | MoraleInc @ 3047                | 0000  | 103 | 103 | 103 | All  |
| moraleset                 |       796 | MoraleSet @ 3027                | 0000  | 102 | 102 | 102 | All  |
| matchhp                   |       797 | MatchHP @ 6994                  | 0000  | –   | –   | –   | –    |
| movebetweenareas          |       798 | MoveBetweenAreas @ 2671         | 0000  | –   | 225 | –   | All  |
| movebetweenareaseffect    |       799 | MoveBetweenAreas @ 2671         | 0000  | –   | 225 | –   | –    |
| movecontainercontents     |       800 | MoveContainerContents @ 5964    | 0000  | –   | –   | –   | EE   |
| movecursorpoint           |       801 | MoveCursorPoint @ 6697          | 0000  | 59  | 59  | 59  | All  |
| moveglobal                |       802 | MoveGlobal @ 732                | 0000  | 197 | 197 | 197 | All  |
| moveglobalobject          |       803 | MoveGlobalObject @ 746          | 0000  | –   | 291 | –   | All  |
| moveglobalobjectoffscreen |       804 | MoveGlobalObjectOffScreen @ 751 | 0000  | –   | 234 | –   | All  |
| moveglobalsto             |       805 | MoveGlobalsTo @ 698             | 0000  | –   | 310 | –   | All  |
| movetocenterofscreen      |       807 | MoveToCenterOfScreen @ 1560     | 0004  | –   | 239 | –   | All  |
| movetocampaign            |       808 | MoveToCampaign @ 7877           | 0004  | –   | –   | –   | EE   |
| movetoexpansion           |       809 | MoveToExpansion @ 654           | 0004  | –   | 343 | –   | EE   |
| movetoobject              |       810 | MoveToObject @ 1494             | 0204  | 22  | 22  | 22  | All  |
| movetoobjectfollow        |       811 | MoveToObjectFollow @ 1504       | 0204  | 180 | 180 | 180 | All  |
| movetoobjectnointerrupt   |       812 | MoveToObjectNoInterrupt @ 1484  | 0204  | 208 | 208 | –   | All  |
| movetoobjectoffset        |       813 | MoveToObject @ 1494             | 0204  | –   | –   | –   | EE   |
| movetoobjectuntilsee      |       814 | MoveToObjectUntilSee @ 1499     | 0204  | –   | –   | 263 | –    |
| movetooffset              |       815 | MoveToOffset @ 1580             | 0204  | 107 | 107 | 107 | All  |
| movetopoint               |       816 | MoveToPoint @ 1313              | 0204  | 23  | 23  | 23  | All  |
| movetopointnointerrupt    |       817 | MoveToPointNoInterrupt @ 1219   | 0204  | 207 | 207 | –   | All  |
| movetopointnorecticle     |       818 | MoveToPointNoRecticle @ 1202    | 0204  | 90  | 90  | 90  | All  |
| movetosavedlocation       |       819 | MoveToSavedLocation @ 1341      | 000C  | –   | 297 | –   | –    |
| movetosavedlocationn      |       821 | MoveToSavedLocation @ 1341      | 000C  | –   | 297 | –   | All  |
| moveviewobject            |       822 | MoveViewObject @ 1160           | 0000  | 50  | 50  | 50  | All  |
| moveviewpoint             |       823 | MoveViewPoint @ 1152            | 0000  | 49  | 49  | 49  | All  |
| moveviewpointuntildone    |       824 | MoveViewPointUntilDone @ 1170   | 0004  | –   | –   | 264 | –    |
| multiplayersync           |       825 | MultiPlayerSync @ 7744          | 0000  | 183 | 183 | 183 | All  |

## N

| Name         | Link line | Handler @ line       | Flags | BG1 | BG2 | IWD | Base |
| ------------ | --------: | -------------------- | ----- | --- | --- | --- | ---- |
| nidspecial1  |       826 | NIDSpecial1 @ 2236   | 0304  | 70  | 70  | 70  | All  |
| nidspecial2  |       827 | NIDSpecial2 @ 2241   | 0004  | 71  | 71  | 71  | All  |
| nidspecial3  |       828 | Attack @ 5295        | 0304  | 72  | 72  | 72  | All  |
| nidspecial4  |       829 | ProtectObject @ 7200 | 0304  | 73  | 73  | 73  | All  |
| nidspecial5  |       830 | UseItem @ 6820       | 0304  | 74  | 74  | 74  | All  |
| nidspecial6  |       831 | Spell @ 2687         | 0304  | 75  | 75  | 75  | All  |
| nidspecial7  |       832 | SpellNoDec @ 2700    | 0304  | 76  | 76  | 76  | All  |
| nidspecial8  |       833 | SpellPoint @ 2693    | 0204  | 77  | 77  | 77  | All  |
| nidspecial9  |       834 | ToggleDoor @ 2612    | 0004  | 78  | 78  | 78  | All  |
| nidspecial10 |       835 | NoAction @ 98        | 0000  | 79  | 79  | 79  | All  |
| nidspecial11 |       836 | NoAction @ 98        | 0000  | 80  | 80  | 80  | All  |
| nidspecial12 |       837 | NoAction @ 98        | 0000  | 81  | 81  | 81  | All  |
| noaction     |       838 | NoAction @ 98        | 0000  | 0   | 0   | 0   | All  |

## O

| Name                   | Link line | Handler @ line                | Flags | BG1 | BG2 | IWD | Base |
| ---------------------- | --------: | ----------------------------- | ----- | --- | --- | --- | ---- |
| opendoor               |       839 | OpenDoor @ 2572               | 0000  | 143 | 143 | 143 | All  |
| overrideareadifficulty |       840 | OverrideAreaDifficulty @ 7864 | 0000  | –   | –   | –   | –    |

## P

| Name                  | Link line | Handler @ line               | Flags | BG1 | BG2 | IWD | Base |
| --------------------- | --------: | ---------------------------- | ----- | --- | --- | --- | ---- |
| panic                 |       841 | Panic @ 5070                 | 0200  | 24  | 24  | 24  | All  |
| permanentstatchange   |       842 | PermanentStatChange @ 337    | 0000  | –   | –   | –   | –    |
| pausegame             |       843 | PauseGame @ 6540             | 0004  | –   | 218 | –   | All  |
| picklock              |       844 | PickLock @ 2520              | 0004  | 145 | 145 | 145 | All  |
| pickpockets           |       845 | PickPockets @ 4647           | 0004  | 25  | 25  | 25  | All  |
| pickupitem            |       846 | PickUpItem @ 6361            | 0000  | –   | 257 | –   | All  |
| playbardsong          |       847 | PlayBardSong @ 6003          | 0200  | –   | –   | 276 | –    |
| playdead              |       848 | PlayDead @ 3304              | 0204  | 40  | 40  | 40  | All  |
| playdeadinterruptable |       849 | PlayDeadInterruptible @ 3326 | 0204  | –   | 290 | –   | All  |
| playerdialog          |       850 | PlayerDialogue @ 2230        | 0024  | 139 | 139 | 139 | All  |
| playerdialogue        |       851 | PlayerDialogue @ 2230        | 0024  | –   | 139 | –   | –    |
| playsequence          |       852 | PlaySequence @ 2166          | 0000  | –   | –   | 235 | –    |
| playsequenceglobal    |       853 | PlaySequenceGlobal @ 2173    | 0000  | –   | –   | –   | –    |
| playsequencetimed     |       854 | PlaySequenceTimed @ 2115     | 0000  | –   | –   | –   | –    |
| playsong              |       855 | StartSong @ 1861             | 0000  | –   | 317 | –   | All  |
| playsound             |       856 | PlaySound @ 1933             | 0000  | 26  | 26  | 26  | All  |
| playsoundnotranged    |       857 | PlaySoundNotRanged @ 1951    | 0000  | –   | –   | –   | EE   |
| playsoundpoint        |       858 | PlaySoundPoint @ 1945        | 0000  | –   | –   | –   | –    |
| plunder               |       859 | Plunder @ 4595               | 0204  | –   | –   | –   | –    |
| polymorph             |       860 | Polymorph @ 6143             | 0000  | 146 | 146 | 146 | All  |
| polymorphcopy         |       861 | PolymorphCopy @ 6152         | 0000  | –   | 270 | –   | All  |
| polymorphcopybase     |       862 | PolymorphCopyBase @ 6167     | 0000  | –   | 285 | –   | All  |
| polymorphex           |       863 | Polymorph @ 6143             | 0000  | –   | –   | –   | –    |
| protectobject         |       864 | ProtectObject @ 7200         | 0000  | 87  | 87  | 87  | All  |
| protectpoint          |       865 | ProtectPoint @ 7185          | 0004  | 27  | 27  | 27  | All  |

## Q

| Name     | Link line | Handler @ line  | Flags | BG1 | BG2 | IWD | Base |
| -------- | --------: | --------------- | ----- | --- | --- | --- | ---- |
| quitgame |       866 | QuitGame @ 4912 | 0000  | –   | –   | –   | –    |

## R

| Name                              | Link line | Handler @ line                           | Flags | BG1 | BG2 | IWD | Base |
| --------------------------------- | --------: | ---------------------------------------- | ----- | --- | --- | --- | ---- |
| randomfly                         |       867 | RandomFly @ 5781                         | 0204  | 100 | 100 | 100 | All  |
| randomrun                         |       868 | RandomRun @ 5740                         | 0204  | –   | –   | –   | –    |
| randomturn                        |       869 | RandomTurn @ 6089                        | 0004  | 130 | 130 | 130 | All  |
| randomwalk                        |       870 | RandomWalk @ 5730                        | 0204  | 85  | 85  | 85  | All  |
| randomwalktime                    |       871 | RandomWalk @ 5730                        | 0204  | –   | –   | –   | EE   |
| randomwalkcontinuous              |       872 | RandomWalkContinuous @ 5750              | 0204  | 200 | 200 | 200 | All  |
| randomwalkcontinuoustime          |       873 | RandomWalkContinuous @ 5750              | 0204  | –   | –   | –   | EE   |
| realsetglobaltimer                |       874 | RealSetGlobalTimer @ 176                 | 0008  | –   | 268 | –   | All  |
| reallyforcespell                  |       875 | ReallyForceSpell @ 2743                  | 4204  | 181 | 181 | 181 | All  |
| reallyforcespellres               |       876 | ReallyForceSpell @ 2743                  | 4204  | 181 | 181 | –   | –    |
| reallyforcespelldead              |       877 | ReallyForceSpellDead @ 2758              | 0004  | –   | 240 | –   | All  |
| reallyforcespelldeadres           |       878 | ReallyForceSpellDead @ 2758              | 0004  | –   | 240 | –   | –    |
| reallyforcespelllevel             |       879 | ReallyForceSpell @ 2743                  | 0204  | –   | –   | –   | –    |
| reallyforcespellpoint             |       880 | ReallyForceSpellPoint @ 2751             | 0204  | –   | 337 | –   | EE   |
| reallyforcespellpointres          |       881 | ReallyForceSpellPoint @ 2751             | 0204  | –   | 337 | –   | –    |
| recoil                            |       882 | Recoil @ 3369                            | 0200  | 39  | 39  | 39  | All  |
| regainpaladinhood                 |       883 | RegainPaladinHood @ 4106                 | 0000  | –   | 283 | –   | All  |
| regainrangerhood                  |       884 | RegainRangerHood @ 4122                  | 0000  | –   | 284 | –   | All  |
| removeareaflag                    |       885 | RemoveAreaFlag @ 72                      | 0000  | –   | 333 | –   | EE   |
| removeareatype                    |       886 | RemoveAreaType @ 92                      | 0000  | –   | 331 | –   | EE   |
| removefamiliar                    |       887 | RemoveFamiliar @ 202                     | 0000  | –   | 217 | –   | All  |
| removejournalentry                |       888 | RemoveJournalEntry @ 3866                | 0000  | –   | –   | –   | –    |
| removemapnote                     |       889 | RemoveMapnote @ 5191                     | 0000  | –   | 328 | –   | EE   |
| removepaladinhood                 |       890 | RemovePaladinHood @ 4076                 | 0000  | –   | 281 | –   | All  |
| removerangerhood                  |       891 | RemoveRangerHood @ 4091                  | 0000  | –   | 282 | –   | All  |
| removespell                       |       892 | RemoveSpell @ 5455                       | 0000  | 147 | 147 | 147 | All  |
| removestoreitem                   |       893 | RemoveStoreItem @ 7811                   | 0000  | –   | –   | –   | EE   |
| removetraps                       |       894 | RemoveTraps @ 2439                       | 0004  | 28  | 28  | 28  | All  |
| removeworldmapareaflag            |       895 | RemoveWorldmapAreaFlag @ 5122            | 0000  | –   | –   | –   | EE   |
| reputationinc                     |       896 | ReputationInc @ 4054                     | 0000  | 163 | 163 | 163 | All  |
| reputationset                     |       897 | ReputationSet @ 4049                     | 0000  | 162 | 162 | 162 | All  |
| reserved                          |       898 | –                                        | 0000  | –   | –   | –   | –    |
| resetfogofwar                     |       899 | UndoExplore @ 5411                       | 0000  | –   | –   | –   | –    |
| resetjoinrequests                 |       900 | –                                        | 0000  | –   | –   | 272 | –    |
| resetmorale                       |       901 | ResetMorale @ 3084                       | 0000  | –   | –   | –   | EE   |
| resetplayerai                     |       902 | ResetPlayerAI @ 921                      | 0000  | –   | –   | –   | EE   |
| rest                              |       903 | Rest @ 5543                              | 0200  | 96  | 96  | 96  | All  |
| restnospells                      |       904 | RestNoSpells @ 5555                      | 0000  | –   | 243 | –   | All  |
| restorepartylocations             |       905 | RestorePartyLocation @ 1538              | 0000  | –   | 237 | –   | All  |
| restorezoomlevel                  |       906 | RestoreZoomLevel @ 7938                  | 0000  | –   | –   | –   | EE   |
| restparty                         |       907 | RestParty @ 5520                         | 0000  | –   | 230 | 230 | All  |
| restpartyex                       |       908 | RestPartyEx @ 5529                       | 0000  | –   | –   | –   | –    |
| restuntilhealed                   |       909 | RestUntilHealed @ 5566                   | 0000  | –   | –   | 258 | –    |
| returntosavedlocation             |       911 | ReturnToSavedLocation @ 1360             | 0204  | –   | –   | 237 | –    |
| returntosavedlocationdelete       |       912 | ReturnToSavedLocationDelete @ 1418       | 0204  | –   | –   | 262 | –    |
| returntosavedplace                |       913 | ReturnToSavedLocation @ 1360             | 0204  | –   | –   | –   | –    |
| returntostartloc                  |       914 | ReturnToStartLocation @ 1447             | 0204  | –   | –   | –   | –    |
| revealareaonmap                   |       915 | RevealAreaOnMap @ 5092                   | 0000  | 170 | 170 | 170 | All  |
| runawayfrom                       |       916 | RunAwayFrom @ 1598                       | 0204  | 29  | 29  | 29  | All  |
| runawayfromex                     |       917 | RunAwayFrom @ 1598                       | 0204  | –   | –   | –   | –    |
| runawayfromnointerrupt            |       918 | RunAwayFromNoInterrupt @ 1608            | 0204  | 184 | 184 | 184 | All  |
| runawayfromnointerruptnoleavearea |       919 | RunAwayFromNoInterruptNoLeaveArea @ 1613 | 0204  | –   | –   | –   | EE   |
| runawayfromnoleavearea            |       920 | RunAwayFromNoLeaveArea @ 1603            | 0204  | –   | –   | 250 | EE   |
| runawayfrompoint                  |       921 | RunAwayFromPoint @ 1619                  | 0204  | –   | –   | –   | –    |
| runfollow                         |       922 | RunAwayFrom @ 1598                       | 0204  | –   | –   | –   | –    |
| runningattack                     |       923 | RunningAttack @ 5273                     | 0204  | –   | –   | –   | –    |
| runningattacknosound              |       924 | RunningAttackNoSound @ 5229              | 0204  | –   | –   | –   | –    |
| runtoobject                       |       925 | RunToObject @ 1489                       | 0204  | –   | –   | –   | –    |
| runtopoint                        |       926 | RunToPoint @ 1256                        | 0004  | –   | –   | –   | –    |
| runtopointnorecticle              |       927 | RunToPointNoRecticle @ 1238              | 0204  | –   | –   | –   | –    |
| runtosavedlocation                |       928 | RunToSavedLocation @ 1387                | 0204  | –   | –   | –   | –    |

## S

| Name                             | Link line | Handler @ line                          | Flags | BG1 | BG2 | IWD | Base |
| -------------------------------- | --------: | --------------------------------------- | ----- | --- | --- | --- | ---- |
| savegame                         |       929 | SaveGame @ 6194                         | 0000  | –   | 190 | 275 | All  |
| savelocation                     |       930 | SaveLocation @ 979                      | 0000  | –   | 244 | –   | All  |
| saveplace                        |       931 | SaveLocation @ 979                      | 0000  | –   | –   | –   | –    |
| saveobjectlocation               |       932 | SaveObjectLocation @ 1029               | 0000  | –   | 245 | –   | All  |
| screenshake                      |       933 | ScreenShake @ 2004                      | 0000  | –   | 254 | –   | All  |
| selectweaponability              |       934 | SelectWeaponAbility @ 6786              | 0000  | 92  | 92  | 92  | All  |
| sendtrigger                      |       935 | SendTrigger @ 5131                      | 0000  | 62  | 62  | 62  | All  |
| setanimstate                     |       936 | PlaySequence @ 2166                     | 0200  | –   | –   | –   | –    |
| setapparentnamestrref            |       937 | SetApparentName @ 3993                  | 0000  | –   | –   | –   | –    |
| setareaflags                     |       938 | SetAreaFlags @ 78                       | 0000  | –   | –   | –   | –    |
| setarearestflag                  |       939 | SetAreaRestFlag @ 55                    | 0000  | –   | 321 | –   | EE   |
| setareascript                    |       940 | SetAreaScript @ 936                     | 0000  | –   | –   | –   | EE   |
| setbeeninpartyflags              |       941 | SetBeenInPartyFlags @ 3731              | 0000  | –   | 324 | –   | EE   |
| setbestweapon                    |       942 | SetBestWeapon @ 6746                    | 0000  | –   | –   | 255 | –    |
| setcorpseenabled                 |       943 | AmbientActivate @ 2068                  | 0000  | –   | –   | –   | –    |
| setcutscenelite                  |       944 | SetCursorState @ 827                    | 0000  | –   | 338 | –   | –    |
| setcursorstate                   |       945 | SetCursorState @ 827                    | 0000  | –   | 338 | –   | EE   |
| setcreatureareaflag              |       946 | SetCreatureAreaFlag @ 3742              | 0000  | –   | –   | –   | –    |
| setcriticalpathobject            |       947 | SetCriticalPathObject @ 3716            | 0000  | –   | –   | –   | –    |
| setcutscenebreakable             |       948 | SetCutSceneBreakable @ 866              | 0000  | –   | –   | –   | EE   |
| setdialog                        |       949 | SetDialogue @ 2179                      | 0000  | 138 | 138 | 138 | All  |
| setdialogrange                   |       950 | SetDialogueRange @ 5705                 | 0000  | –   | –   | –   | –    |
| setdialogue                      |       951 | SetDialogue @ 2179                      | 0000  | –   | 138 | –   | –    |
| setdialoguerange                 |       952 | SetDialogueRange @ 5705                 | 0000  | –   | –   | 256 | –    |
| setdoorflag                      |       953 | SetDoorFlag @ 2403                      | 0000  | –   | –   | –   | –    |
| setdoorlocked                    |       954 | SetDoorLocked @ 2387                    | 0000  | –   | –   | –   | –    |
| setencounterprobability          |       955 | SetEncounterProbability @ 6437          | 0000  | –   | 347 | –   | EE   |
| setextendednight                 |       956 | SetExtendedNight @ 45                   | 0000  | –   | –   | –   | –    |
| setfaction                       |       957 | SetFaction @ 438                        | 0000  | –   | –   | –   | –    |
| setfavouritestokens              |       958 | SetPCStatsTokens @ 7768                 | 0000  | –   | –   | –   | –    |
| setgabber                        |       959 | SetGabber @ 4035                        | 0000  | –   | 249 | –   | All  |
| setglobal                        |       960 | SetGlobal @ 108                         | 0008  | 30  | 30  | 30  | All  |
| setglobalrandom                  |       961 | SetGlobalRandom @ 113                   | 0008  | –   | –   | –   | EE   |
| setglobalrandomplus              |       962 | SetGlobalRandom @ 113                   | 0008  | –   | –   | –   | –    |
| setglobaltimer                   |       963 | SetGlobalTimer @ 138                    | 0008  | 115 | 115 | 115 | All  |
| setglobaltimeronce               |       964 | SetGlobalTimerOnce @ 165                | 0008  | –   | –   | –   | –    |
| setglobaltimerrandom             |       965 | SetGlobalTimerRandom @ 147              | 0008  | –   | –   | –   | EE   |
| setglobaltint                    |       966 | SetGlobalTint @ 5714                    | 0000  | –   | –   | –   | –    |
| sethomelocation                  |       967 | SetHomeLocation @ 5021                  | 0000  | –   | 261 | –   | All  |
| sethp                            |       968 | SetHP @ 452                             | 0000  | –   | –   | 254 | –    |
| sethppercent                     |       969 | SetHPPercent @ 466                      | 0000  | –   | –   | –   | –    |
| setinternal                      |       970 | SetInternal @ 3871                      | 0000  | –   | –   | 239 | –    |
| setinterrupt                     |       971 | SetInterrupt @ 6777                     | 3000  | 86  | 86  | 86  | All  |
| setitemflags                     |       972 | SetItemFlags @ 4301                     | 0000  | –   | –   | –   | EE   |
| setleavepartydialogfile          |       973 | SetLeavePartyDialogFile @ 3676          | 0000  | 175 | 175 | 175 | All  |
| setleavepartydialoguefile        |       974 | SetLeavePartyDialogFile @ 3676          | 0000  | –   | 175 | –   | –    |
| setmarkedspell                   |       975 | SetMarkedSpell @ 5687                   | 0000  | –   | –   | –   | –    |
| setmasterarea                    |       976 | SetMasterArea @ 5033                    | 0000  | 185 | 185 | 185 | All  |
| setmazeeasier                    |       977 | SetMazeEasier @ 5878                    | 0000  | –   | –   | –   | –    |
| setmazeharder                    |       978 | SetMazeHarder @ 5886                    | 0000  | –   | –   | –   | –    |
| setmoraleai                      |       979 | SetMoraleAI @ 3008                      | 0000  | –   | 221 | –   | All  |
| setmusic                         |       980 | SetMusic @ 1922                         | 0000  | –   | –   | –   | EE   |
| setmytarget                      |       981 | SetMyTarget @ 2154                      | 0000  | –   | –   | –   | –    |
| setname                          |       982 | SetApparentName @ 3993                  | 0000  | –   | 288 | –   | All  |
| setnamelessclass                 |       983 | SetNamelessClass @ 267                  | 0000  | –   | –   | –   | –    |
| setnamelessdeath                 |       984 | SetNamelessDeath @ 7711                 | 0000  | –   | –   | –   | –    |
| setnamelessdeathparty            |       985 | SetNamelessDeathParty @ 7722            | 0000  | –   | –   | –   | –    |
| setnamelessdisguise              |       986 | SetNamelessDisguise @ 276               | 0000  | –   | –   | –   | –    |
| setnooneontrigger                |       987 | SetNoOneOnTrigger @ 6553                | 0000  | –   | –   | –   | –    |
| setnowaitx                       |       988 | NoAction @ 98                           | 0000  | –   | –   | –   | EE   |
| setnumtimestalkedto              |       989 | SetNumTimesTalkedTo @ 3661              | 0000  | 166 | 166 | 166 | All  |
| setoriginalclass                 |       990 | SetOriginalClass @ 7750                 | 0000  | –   | –   | –   | –    |
| setplayersound                   |       991 | SetPlayerSound @ 944                    | 0000  | –   | 320 | –   | All  |
| setquestdone                     |       992 | SetQuestDone @ 3858                     | 0000  | –   | 235 | –   | All  |
| setregularnamestrref             |       993 | SetRegularName @ 4003                   | 0000  | –   | –   | –   | –    |
| setrestencounterchance           |       994 | SetRestEncounterChance @ 4869           | 0000  | –   | –   | –   | –    |
| setrestencounterprobabilityday   |       995 | SetRestEncounterProbabilityDay @ 4856   | 0000  | –   | 314 | –   | All  |
| setrestencounterprobabilitynight |       996 | SetRestEncounterProbabilityNight @ 4862 | 0000  | –   | 315 | –   | All  |
| setsavedlocation                 |       997 | SetSavedLocation @ 988                  | 0000  | –   | –   | 236 | –    |
| setsavedlocationpoint            |       998 | SetSavedLocationPoint @ 1007            | 0000  | –   | –   | 249 | –    |
| setscriptname                    |       999 | SetScriptName @ 5484                    | 0000  | –   | –   | –   | –    |
| setselection                     |      1000 | SetSelection @ 7058                     | 0000  | –   | –   | –   | –    |
| setsequence                      |      1001 | PlaySequence @ 2166                     | 0000  | –   | 345 | –   | EE   |
| setstartpos                      |      1002 | SetStartPos @ 1020                      | 0000  | –   | –   | 269 | –    |
| setteam                          |      1003 | SetTeam @ 501                           | 0000  | –   | –   | –   | –    |
| setteambit                       |      1004 | SetTeamBit @ 517                        | 0000  | –   | –   | –   | –    |
| settextcolor                     |      1005 | SetTextColor @ 3757                     | 0000  | –   | –   | –   | –    |
| settrackstring                   |      1006 | SetTrackString @ 7684                   | 0000  | –   | –   | –   | –    |
| settoken                         |      1007 | SetToken @ 3278                         | 0000  | –   | 247 | –   | All  |
| settoken2da                      |      1008 | SetToken2DA @ 7665                      | 0000  | –   | –   | –   | –    |
| settokenglobal                   |      1009 | SetTokenGlobal @ 3286                   | 0008  | –   | 335 | –   | EE   |
| settokenobject                   |      1010 | SetTokenObject @ 3293                   | 0000  | –   | 248 | –   | All  |
| setupwish                        |      1011 | SetupWish @ 7645                        | 0000  | –   | 348 | –   | EE   |
| setupwishobject                  |      1012 | SetupWishObject @ 7652                  | 0000  | –   | 349 | –   | EE   |
| setvisualrange                   |      1013 | SetVisualRange @ 3780                   | 0000  | –   | –   | 259 | –    |
| setworldmap                      |      1014 | SetWorldmap @ 7857                      | 0000  | –   | –   | –   | EE   |
| setzoomviewport                  |      1015 | SetZoomViewport @ 7904                  | 0000  | –   | –   | –   | EE   |
| sg                               |      1016 | SG @ 103                                | 0000  | –   | 307 | –   | All  |
| shout                            |      1017 | Shout @ 5140                            | 0000  | 106 | 106 | 106 | All  |
| sinisterpoof                     |      1018 | CreateVisualEffect @ 1986               | 0000  | –   | –   | –   | –    |
| smallwait                        |      1019 | SmallWait @ 1109                        | 0004  | 83  | 83  | 83  | All  |
| smallwaitrandom                  |      1020 | SmallWaitRandom @ 1124                  | 0204  | –   | –   | –   | –    |
| soundactivate                    |      1021 | SoundActivate @ 2056                    | 0000  | –   | 316 | –   | All  |
| spawnptactivate                  |      1022 | SpawnPtActivate @ 6451                  | 0000  | –   | 209 | –   | All  |
| spawnptdeactivate                |      1023 | SpawnPtDeactivate @ 6462                | 0000  | –   | 210 | –   | All  |
| spawnptspawn                     |      1024 | SpawnPtSpawn @ 6473                     | 0000  | –   | 211 | –   | All  |
| spell                            |      1025 | Spell @ 2687                            | 4204  | 31  | 31  | 31  | All  |
| spellcasteffect                  |      1026 | SpellCastEffect @ 7419                  | 0000  | –   | –   | –   | –    |
| spellhiteffectpoint              |      1027 | SpellHitEffectPoint @ 7533              | 0000  | –   | –   | –   | –    |
| spellhiteffectsprite             |      1028 | SpellHitEffectSprite @ 7481             | 0000  | –   | –   | –   | –    |
| spellnodec                       |      1029 | SpellNoDec @ 2700                       | 4204  | 191 | 191 | 191 | All  |
| spellpoint                       |      1030 | SpellPoint @ 2693                       | 4204  | 95  | 95  | 95  | All  |
| spellpointnodec                  |      1031 | SpellPointNoDec @ 2707                  | 4204  | 192 | 192 | 192 | All  |
| spellwait                        |      1032 | Spell @ 2687                            | 4204  | –   | –   | –   | –    |
| startcombatcounter               |      1033 | StartCombatCounter @ 1914               | 0000  | –   | 275 | –   | All  |
| startcutscene                    |      1034 | StartCutScene @ 851                     | 0000  | 120 | 120 | 120 | All  |
| startcutsceneex                  |      1035 | StartCutScene @ 851                     | 0000  | –   | –   | –   | –    |
| startcutscenemode                |      1036 | StartCutSceneMode @ 840                 | 0000  | 121 | 121 | 121 | All  |
| startdialog                      |      1037 | StartDialogue @ 2199                    | 0024  | 137 | 137 | 137 | All  |
| startdialoginterrupt             |      1038 | StartDialogueInterrupt @ 2310           | 0024  | –   | 266 | –   | All  |
| startdialogue                    |      1039 | StartDialogue @ 2199                    | 0024  | –   | 137 | –   | –    |
| startdialogueinterrupt           |      1040 | StartDialogueInterrupt @ 2310           | 0024  | –   | 266 | –   | –    |
| startdialognoname                |      1041 | StartDialogue @ 2199                    | 0024  | –   | 334 | –   | EE   |
| startdialognoset                 |      1042 | StartDialogueNoSet @ 2317               | 0024  | –   | 198 | –   | –    |
| startdialognosetinterrupt        |      1043 | StartDialogueNoSetInterrupt @ 2322      | 0024  | –   | 267 | –   | –    |
| startdialogoverride              |      1044 | StartDialogueOverride @ 2206            | 0024  | –   | 293 | –   | All  |
| startdialogoverrideinterrupt     |      1045 | StartDialogueOverrideInterrupt @ 2218   | 0024  | –   | 294 | –   | All  |
| startdialoguenoname              |      1046 | StartDialogue @ 2199                    | 0024  | –   | –   | –   | –    |
| startdialoguenoset               |      1047 | StartDialogueNoSet @ 2317               | 0024  | 198 | 198 | 198 | All  |
| startdialoguenosetinterrupt      |      1048 | StartDialogueNoSetInterrupt @ 2322      | 0024  | –   | 267 | –   | All  |
| startdialogueoverride            |      1049 | StartDialogueOverride @ 2206            | 0024  | –   | –   | –   | –    |
| startdialogueoverrideinterrupt   |      1050 | StartDialogueOverrideInterrupt @ 2218   | 0024  | –   | –   | –   | –    |
| startmovie                       |      1051 | StartMovie @ 3670                       | 0004  | 167 | 167 | 167 | All  |
| startmusic                       |      1052 | StartMusic @ 1884                       | 0000  | 187 | 187 | 187 | All  |
| startrainnow                     |      1053 | StartRainNow @ 5910                     | 0000  | –   | 344 | –   | EE   |
| startrandomtimer                 |      1054 | StartRandomTimer @ 132                  | 0000  | –   | –   | 232 | EE   |
| startsong                        |      1055 | StartSong @ 1861                        | 0000  | –   | –   | –   | –    |
| startstore                       |      1056 | StartStore @ 5428                       | 0000  | 150 | 150 | 150 | All  |
| starttimer                       |      1057 | StartTimer @ 127                        | 0000  | 61  | 61  | 61  | All  |
| stateoverrideflag                |      1058 | StateOverrideFlag @ 7691                | 0000  | –   | 313 | –   | All  |
| stateoverridetime                |      1059 | StateOverrideTime @ 7696                | 0000  | –   | 312 | –   | All  |
| staticpalette                    |      1060 | StaticPalette @ 2104                    | 0000  | –   | 341 | –   | EE   |
| staticsequence                   |      1061 | PlaySequence @ 2166                     | 0000  | –   | 340 | –   | EE   |
| staticstart                      |      1062 | StaticStart @ 2084                      | 0000  | –   | 213 | –   | All  |
| staticstop                       |      1063 | StaticStop @ 2094                       | 0000  | –   | 214 | –   | All  |
| stopjoinrequests                 |      1064 | NoAction @ 98                           | 0000  | –   | –   | 271 | –    |
| stickysinisterpoof               |      1065 | CreateVisualEffectObjectSticky @ 1972   | 0000  | –   | –   | –   | –    |
| stopmoving                       |      1066 | StopMoving @ 4933                       | 0000  | –   | –   | –   | –    |
| storepartylocations              |      1067 | StorePartyLocation @ 1525               | 0000  | –   | 236 | –   | All  |
| storezoomlevel                   |      1068 | StoreZoomLevel @ 7929                   | 0000  | –   | –   | –   | EE   |
| swing                            |      1069 | Swing @ 3348                            | 0200  | 38  | 38  | 38  | All  |
| swingonce                        |      1070 | SwingOnce @ 3359                        | 0200  | –   | 339 | –   | EE   |

## T

| Name                  | Link line | Handler @ line               | Flags | BG1 | BG2 | IWD | Base |
| --------------------- | --------: | ---------------------------- | ----- | --- | --- | --- | ---- |
| transferinventory     |       806 | MoveInventory @ 4629         | 0000  | –   | –   | –   | –    |
| takecreatureitems     |      1071 | TakeCreatureItems @ 4357     | 0000  | –   | –   | –   | EE   |
| takeitemlist          |      1072 | TakeItemList @ 4792          | 0000  | –   | –   | –   | –    |
| takeitemlistparty     |      1073 | TakeItemListParty @ 4809     | 0000  | –   | 220 | –   | All  |
| takeitemlistpartynum  |      1074 | TakeItemListPartyNum @ 4826  | 0000  | –   | 226 | –   | All  |
| takeitemreplace       |      1075 | TakeItemReplace @ 4334       | 0000  | –   | 278 | –   | All  |
| takeobjectgoldglobal  |      1076 | TakeObjectGoldGlobal @ 2922  | 0000  | –   | –   | –   | EE   |
| takepartygold         |      1077 | TakePartyGold @ 2908         | 0000  | 117 | 117 | 117 | All  |
| takepartyitem         |      1078 | TakePartyItem @ 4151         | 0000  | 116 | 116 | 116 | All  |
| takepartyitemall      |      1079 | TakePartyItemAll @ 4190      | 0000  | 188 | 188 | 188 | All  |
| takepartyitemnum      |      1080 | TakePartyItemNum @ 4163      | 0000  | 204 | 204 | –   | All  |
| takepartyitemrange    |      1081 | TakePartyItemRange @ 4178    | 0000  | 193 | 193 | 193 | All  |
| teleportparty         |      1082 | TeleportParty @ 646          | 0000  | –   | –   | –   | –    |
| textscreen            |      1083 | TextScreen @ 3698            | 0000  | –   | 199 | 199 | All  |
| timedmovetopoint      |      1084 | TimedMoveToPoint @ 1275      | 0204  | –   | –   | 261 | –    |
| tomsstringdisplayer   |      1085 | DisplayMessage @ 1650        | 0000  | –   | –   | 266 | –    |
| transformitem         |      1086 | TransformItem @ 7286         | 0000  | –   | –   | –   | EE   |
| transformitemall      |      1087 | TransformItemAll @ 7305      | 0000  | –   | –   | –   | –    |
| transformpartyitem    |      1088 | TransformPartyItem @ 7295    | 0000  | –   | –   | –   | –    |
| transformpartyitemall |      1089 | TransformPartyItemAll @ 7314 | 0000  | –   | –   | –   | –    |
| triggeractivation     |      1090 | TriggerActivation @ 535      | 0000  | 177 | 177 | 177 | All  |
| triggerwalkto         |      1091 | TriggerWalkTo @ 1473         | 0204  | –   | 329 | –   | EE   |
| turn                  |      1092 | Turn @ 6060                  | 0000  | 33  | 33  | 33  | All  |
| turnamt               |      1093 | TurnAMT @ 6077               | 0004  | –   | –   | 277 | –    |

## U

| Name               | Link line | Handler @ line      | Flags | BG1 | BG2 | IWD | Base |
| ------------------ | --------: | ------------------- | ----- | --- | --- | --- | ---- |
| undoexplore        |      1094 | UndoExplore @ 5411  | 0000  | 64  | 64  | 64  | All  |
| unhide             |      1095 | Unhide @ 6047       | 0000  | –   | –   | –   | –    |
| unhidegui          |      1096 | UnhideGUI @ 2014    | 0000  | –   | 287 | 274 | All  |
| unloadarea         |      1097 | UnloadArea @ 4014   | 0000  | –   | –   | –   | –    |
| unlock             |      1098 | Unlock @ 2369       | 0000  | 196 | 196 | 196 | All  |
| unlockscroll       |      1099 | UnlockScroll @ 2035 | 0000  | 136 | 136 | 136 | All  |
| unmakeglobal       |      1100 | UnMakeGlobal @ 2849 | 0000  | –   | –   | –   | –    |
| usecontainer       |      1101 | UseContainer @ 5799 | 0004  | 112 | 112 | 112 | All  |
| usedoor            |      1102 | UseDoor @ 6578      | 0004  | 142 | 142 | 142 | All  |
| useitem            |      1103 | UseItem @ 6820      | 0004  | 34  | 34  | 34  | All  |
| useitemability     |      1104 | UseItem @ 6820      | 0004  | –   | –   | –   | –    |
| useitempoint       |      1105 | UseItemPoint @ 6923 | 0004  | 97  | 97  | 97  | All  |
| useitempointslot   |      1106 | UseItemPoint @ 6923 | 0004  | 97  | 97  | 97  | –    |
| useitemslot        |      1107 | UseItem @ 6820      | 0004  | 34  | 34  | 34  | –    |
| useitemslotability |      1108 | UseItem @ 6820      | 0004  | –   | 34  | –   | –    |

## V

| Name               | Link line | Handler @ line           | Flags | BG1 | BG2 | IWD | Base |
| ------------------ | --------: | ------------------------ | ----- | --- | --- | --- | ---- |
| vequip             |      1109 | SetArmourLevel @ 5720    | 0000  | 69  | 69  | 69  | All  |
| verbalconstant     |      1110 | VerbalConstant @ 969     | 0000  | 132 | 132 | 132 | All  |
| verbalconstanthead |      1111 | VerbalConstantHead @ 960 | 0000  | –   | 271 | –   | All  |

## W

| Name          | Link line | Handler @ line       | Flags | BG1 | BG2 | IWD       | Base |
| ------------- | --------: | -------------------- | ----- | --- | --- | --------- | ---- |
| wait          |      1112 | Wait @ 1076          | 0004  | 63  | 63  | 63        | All  |
| waitanimation |      1113 | WaitAnimation @ 2134 | 0004  | –   | –   | –         | –    |
| waitrandom    |      1114 | WaitRandom @ 1054    | 0204  | –   | –   | 219 / 231 | EE   |
| waitsync      |      1115 | WaitSync @ 1093      | 0004  | –   | –   | –         | EE   |
| weather       |      1116 | Weather @ 5915       | 0000  | 67  | 67  | 67        | All  |

## X

| Name       | Link line | Handler @ line    | Flags | BG1 | BG2 | IWD | Base |
| ---------- | --------: | ----------------- | ----- | --- | --- | --- | ---- |
| xequipitem |      1117 | XEquipItem @ 4391 | 0000  | –   | –   | –   | EE   |

## Z

| Name     | Link line | Handler @ line  | Flags | BG1 | BG2 | IWD | Base |
| -------- | --------: | --------------- | ----- | --- | --- | --- | ---- |
| zoomlock |      1118 | ZoomLock @ 7894 | 0000  | –   | –   | –   | EE   |
