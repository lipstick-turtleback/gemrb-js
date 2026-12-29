# Trigger registrations

[Oracle registration check](../../../test/scripting/registrations/triggers.test.js) · [Specification](../../index.md) · [Linking algorithm](../registrations.md) · [Trigger execution](../events.md)

Find the script spelling in the first column. The next two columns locate the registration in GemRB core/GameScript/GameScript.cpp and the handler definition in core/GameScript/Triggers.cpp. Numbers following @ are source lines. A dash in the handler column means a null function pointer. The table is not hand-maintained prose: [the registration check](../../../test/scripting/registrations/triggers.test.js) re-parses `GameScript.cpp`'s `triggernames[]`, the handler bodies in `Triggers.cpp`, `GameScript.h`'s flag macros and the IESDP trigger pages behind the classic columns, then fails on any renamed, inserted, removed or renumbered trigger row, on a handler that moved, on a flags cell that is not the static bit expression, and on a classic cell that the IESDP hex heading does not carry for that name. Use these source lines to find the implementation. File opcodes come from IDS.

Classic columns give IESDP numeric matches by name for BG1 TotS, BG2 ToB and IWD TotL. A dash means no exact match in the sampled source. Base lists installations where this specific registration wins at least one linked slot before GemRB overrides. **All** includes the BG2 demo and all three EEs. **EE** covers all three EEs. D = demo, B = BG:EE, S = BG2:EE and I = IWD:EE. A dash there can reflect a different alias, an unbound name or a null entry. See [coverage and limitations](../registrations.md#coverage-and-limitations).

Flags are static hexadecimal TF bits. 0008 requests string merging. Classic numbers retain 0x4000. See [trigger setup](../registrations.md#building-the-tables) for the condition, object and saved bits.

[A](#a) · [B](#b) · [C](#c) · [D](#d) · [E](#e) · [F](#f) · [G](#g) · [H](#h) · [I](#i) · [J](#j) · [K](#k) · [L](#l) · [M](#m) · [N](#n) · [O](#o) · [P](#p) · [R](#r) · [S](#s) · [T](#t) · [U](#u) · [V](#v) · [W](#w) · [X](#x)

## A

| Name                                            | Link line | Handler @ line             | Flags | BG1    | BG2    | IWD    | Base |
| ----------------------------------------------- | --------: | -------------------------- | ----- | ------ | ------ | ------ | ---- |
| actionlistempty                                 |        61 | ActionListEmpty @ 1517     | 0000  | 0x402B | 0x402B | 0x402B | All  |
| actuallyincombat                                |        62 | ActuallyInCombat @ 4091    | 0000  | –      | 0x40D5 | –      | EE   |
| acquired                                        |        63 | Acquired @ 1205            | 0000  | 0x0001 | 0x0001 | 0x0001 | All  |
| alignment                                       |        64 | Alignment @ 141            | 0000  | 0x400A | 0x400A | 0x400A | All  |
| allegiance                                      |        65 | Allegiance @ 156           | 0000  | 0x400B | 0x400B | 0x400B | All  |
| amiinwatcherskeeppleaseignorethelackofapostophe |        66 | AreaStartsWith @ 2872      | 0000  | –      | 0x40DB | –      | EE   |
| animstate                                       |        67 | AnimState @ 3260           | 0000  | –      | –      | –      | –    |
| anypconmap                                      |        68 | AnyPCOnMap @ 2905          | 0000  | –      | –      | –      | –    |
| anypcseesenemy                                  |        69 | AnyPCSeesEnemy @ 4117      | 0000  | –      | –      | –      | –    |
| areacheck                                       |        70 | AreaCheck @ 2826           | 0000  | –      | 0x407E | –      | All  |
| areacheckobject                                 |        71 | AreaCheckObject @ 2837     | 0000  | –      | 0x40D4 | –      | EE   |
| areacheckallegiance                             |        72 | AreaCheckAllegiance @ 4878 | 0000  | –      | –      | –      | EE   |
| areaflag                                        |        73 | AreaFlag @ 2966            | 0000  | –      | –      | –      | –    |
| arearestdisabled                                |        74 | AreaRestDisabled @ 2975    | 0000  | –      | –      | –      | –    |
| areatype                                        |        75 | AreaType @ 2944            | 0000  | –      | 0x4086 | –      | All  |
| assaltedby                                      |        76 | AttackedBy @ 3405          | 0000  | –      | –      | –      | –    |
| assign                                          |        77 | Assign @ 4630              | 0000  | –      | –      | –      | –    |
| atlocation                                      |        78 | AtLocation @ 1629          | 0000  | –      | –      | –      | –    |
| attackedby                                      |        79 | AttackedBy @ 3405          | 0000  | 0x0002 | 0x0002 | 0x0002 | All  |

## B

| Name               | Link line | Handler @ line            | Flags | BG1    | BG2    | IWD    | Base |
| ------------------ | --------: | ------------------------- | ----- | ------ | ------ | ------ | ---- |
| becamevisible      |        80 | BecameVisible @ 1878      | 0000  | 0x0033 | 0x0033 | 0x0033 | All  |
| beeninparty        |        81 | BeenInParty @ 4334        | 0000  | –      | –      | –      | EE   |
| bitcheck           |        82 | BitCheck @ 511            | 0008  | –      | –      | –      | EE   |
| bitcheckexact      |        83 | BitCheckExact @ 520       | 0008  | –      | –      | –      | –    |
| bitglobal          |        84 | BitGlobal_Trigger @ 534   | 0008  | –      | –      | 0x40A5 | –    |
| bouncingspelllevel |        85 | BouncingSpellLevel @ 4436 | 0000  | –      | –      | –      | –    |
| breakingpoint      |        86 | BreakingPoint @ 34        | 0000  | 0x005C | 0x005C | 0x005C | All  |
| buttondisabled     |        87 | ButtonDisabled @ 4865     | 0000  | –      | –      | –      | EE   |

## C

| Name                   | Link line | Handler @ line                | Flags | BG1    | BG2    | IWD    | Base |
| ---------------------- | --------: | ----------------------------- | ----- | ------ | ------ | ------ | ---- |
| calanderday            |        88 | CalendarDay @ 4247            | 0000  | –      | 0x40A2 | –      | All  |
| calendarday            |        89 | CalendarDay @ 4247            | 0000  | –      | –      | –      | –    |
| calanderdaygt          |        90 | CalendarDayGT @ 4257          | 0000  | –      | 0x40A3 | –      | All  |
| calendardaygt          |        91 | CalendarDayGT @ 4257          | 0000  | –      | –      | –      | –    |
| calanderdaylt          |        92 | CalendarDayLT @ 4267          | 0000  | –      | 0x40A4 | –      | All  |
| calendardaylt          |        93 | CalendarDayLT @ 4267          | 0000  | –      | –      | –      | –    |
| calledbyname           |        94 | CalledByName @ 3220           | 0000  | –      | –      | –      | –    |
| canequipranged         |        95 | CanEquipRanged @ 4829         | 0000  | –      | –      | –      | EE   |
| canturn                |        96 | CanTurn @ 4815                | 0000  | –      | –      | –      | EE   |
| chargecount            |        97 | ChargeCount @ 3805            | 0000  | –      | –      | –      | –    |
| charname               |        98 | CharName @ 3235               | 0000  | –      | 0x40BE | –      | All  |
| checkareadifflevel     |        99 | CheckAreaDiffLevel @ 3582     | 0000  | –      | –      | –      | –    |
| checkdoorflags         |       100 | CheckDoorFlags @ 3885         | 0000  | –      | –      | –      | –    |
| checkitemslot          |       101 | HasItemSlot @ 1110            | 0000  | –      | –      | –      | EE   |
| checkpartyaveragelevel |       102 | CheckPartyAverageLevel @ 3854 | 0000  | –      | –      | 0x40C4 | –    |
| checkpartylevel        |       103 | CheckPartyLevel @ 3845        | 0000  | –      | –      | 0x40AA | –    |
| checkskill             |       104 | CheckSkill @ 2153             | 0000  | –      | –      | –      | –    |
| checkskillgt           |       105 | CheckSkillGT @ 2194           | 0000  | –      | –      | –      | –    |
| checkskilllt           |       106 | CheckSkillLT @ 2236           | 0000  | –      | –      | –      | –    |
| checkspellstate        |       107 | CheckSpellState @ 2557        | 0000  | –      | –      | 0x40AD | EE   |
| checkstat              |       108 | CheckStat @ 2169              | 0000  | 0x4044 | 0x4044 | 0x4044 | All  |
| checkstatgt            |       109 | CheckStatGT @ 2210            | 0000  | 0x4045 | 0x4045 | 0x4045 | All  |
| checkstatlt            |       110 | CheckStatLT @ 2252            | 0000  | 0x4046 | 0x4046 | 0x4046 | All  |
| class                  |       111 | Class @ 173                   | 0000  | 0x400C | 0x400C | 0x400C | All  |
| classex                |       112 | ClassEx @ 188                 | 0000  | –      | –      | 0x4098 | –    |
| classlevel             |       113 | ClassLevel @ 2708             | 0000  | –      | –      | –      | EE   |
| classlevelgt           |       114 | ClassLevelGT @ 2744           | 0000  | –      | –      | –      | EE   |
| classlevellt           |       115 | ClassLevelLT @ 2777           | 0000  | –      | –      | –      | EE   |
| clicked                |       116 | Clicked @ 1714                | 0000  | 0x0070 | 0x0070 | 0x0070 | All  |
| closed                 |       117 | Closed @ 1763                 | 0000  | 0x0053 | 0x0053 | 0x0053 | All  |
| combatcounter          |       118 | CombatCounter @ 3302          | 0000  | –      | 0x4083 | –      | All  |
| combatcountergt        |       119 | CombatCounterGT @ 3307        | 0000  | –      | 0x4085 | –      | All  |
| combatcounterlt        |       120 | CombatCounterLT @ 3312        | 0000  | –      | 0x4084 | –      | All  |
| contains               |       121 | Contains @ 1024               | 0000  | 0x4075 | 0x4075 | 0x4075 | All  |
| currentammo            |       122 | CurrentAmmo @ 4686            | 0000  | –      | –      | –      | EE   |
| currentareais          |       123 | CurrentAreaIs @ 2855          | 0000  | –      | –      | –      | –    |
| cutscenebroken         |       124 | CutSceneBroken @ 4740         | 0000  | –      | –      | –      | EE   |
| creaturehidden         |       125 | CreatureHidden @ 1858         | 0000  | –      | –      | 0x40A7 | –    |
| creatureinarea         |       126 | AreaCheck @ 2826              | 0000  | –      | –      | –      | –    |

## D

| Name          | Link line | Handler @ line       | Flags | BG1    | BG2    | IWD    | Base |
| ------------- | --------: | -------------------- | ----- | ------ | ------ | ------ | ---- |
| damagetaken   |       127 | DamageTaken @ 1985   | 0000  | –      | 0x40CD | –      | All  |
| damagetakengt |       128 | DamageTakenGT @ 1999 | 0000  | –      | 0x40CE | –      | All  |
| damagetakenlt |       129 | DamageTakenLT @ 2013 | 0000  | –      | 0x40CF | –      | All  |
| dead          |       130 | Dead @ 1823          | 0000  | 0x4051 | 0x4051 | 0x4051 | All  |
| delay         |       131 | Delay @ 3965         | 0000  | 0x4027 | 0x4027 | 0x4027 | All  |
| detect        |       132 | Detect @ 2397        | 0000  | 0x4074 | 0x4074 | 0x4074 | All  |
| detected      |       133 | Detected @ 3430      | 0000  | 0x0054 | 0x0054 | 0x0054 | All  |
| die           |       134 | Die @ 1883           | 0000  | 0x0025 | 0x0025 | 0x0025 | All  |
| died          |       135 | Died @ 1888          | 0000  | 0x004A | 0x004A | 0x004A | All  |
| difficulty    |       136 | Difficulty @ 3589    | 0000  | –      | 0x40D0 | 0x40AB | All  |
| difficultygt  |       137 | DifficultyGT @ 3600  | 0000  | –      | 0x40D1 | –      | All  |
| difficultylt  |       138 | DifficultyLT @ 3607  | 0000  | –      | 0x40D2 | –      | All  |
| disarmed      |       139 | Disarmed @ 1719      | 0000  | 0x0056 | 0x0056 | 0x0056 | All  |
| disarmfailed  |       140 | DisarmFailed @ 1745  | 0000  | 0x005F | 0x005F | 0x005F | All  |

## E

| Name               | Link line | Handler @ line            | Flags | BG1    | BG2    | IWD    | Base |
| ------------------ | --------: | ------------------------- | ----- | ------ | ------ | ------ | ---- |
| e                  |       141 | E @ 4667                  | 0000  | –      | –      | –      | –    |
| entered            |       142 | Entered @ 1779            | 0000  | 0x004C | 0x004C | 0x004C | All  |
| entirepartyonmap   |       143 | EntirePartyOnMap @ 2891   | 0000  | –      | –      | –      | –    |
| exists             |       144 | Exists @ 347              | 0000  | 0x400D | 0x400D | 0x400D | All  |
| extendedstatecheck |       145 | ExtendedStateCheck @ 2591 | 0000  | –      | –      | 0x40AC | EE   |
| extraproficiency   |       146 | ExtraProficiency @ 3122   | 0000  | –      | –      | –      | –    |
| extraproficiencygt |       147 | ExtraProficiencyGT @ 3133 | 0000  | –      | –      | –      | –    |
| extraproficiencylt |       148 | ExtraProficiencyLT @ 3144 | 0000  | –      | –      | –      | –    |
| eval               |       149 | Eval @ 4658               | 0000  | –      | –      | –      | –    |

## F

| Name             | Link line | Handler @ line                  | Flags | BG1    | BG2    | IWD    | Base |
| ---------------- | --------: | ------------------------------- | ----- | ------ | ------ | ------ | ---- |
| faction          |       150 | Faction @ 199                   | 0000  | –      | –      | –      | –    |
| failedtoopen     |       151 | OpenFailed @ 1740               | 0000  | –      | –      | –      | –    |
| fallenpaladin    |       152 | FallenPaladin @ 3535            | 0000  | –      | 0x40C0 | –      | All  |
| fallenranger     |       153 | FallenRanger @ 3545             | 0000  | –      | 0x40BF | –      | All  |
| false            |       154 | False @ 1526                    | 0000  | 0x4030 | 0x4030 | 0x4030 | All  |
| forcemarkedspell |       155 | ForceMarkedSpell_Trigger @ 2361 | 0000  | –      | –      | –      | –    |
| frame            |       156 | Frame @ 3901                    | 0000  | –      | –      | –      | –    |

## G

| Name                  | Link line | Handler @ line                 | Flags | BG1    | BG2    | IWD    | Base |
| --------------------- | --------: | ------------------------------ | ----- | ------ | ------ | ------ | ---- |
| g                     |       157 | G_Trigger @ 670                | 0000  | –      | 0x40C6 | –      | All  |
| gender                |       158 | Gender @ 1923                  | 0000  | 0x404D | 0x404D | 0x404D | All  |
| general               |       159 | General @ 475                  | 0000  | 0x400E | 0x400E | 0x400E | All  |
| ggt                   |       160 | GGT_Trigger @ 702              | 0000  | –      | 0x40C7 | –      | All  |
| glt                   |       161 | GLT_Trigger @ 687              | 0000  | –      | 0x40C8 | –      | All  |
| global                |       162 | Global @ 676                   | 0008  | 0x400F | 0x400F | 0x400F | All  |
| globalandglobal       |       163 | GlobalAndGlobal_Trigger @ 559  | 0008  | –      | –      | –      | –    |
| globalband            |       164 | BitCheck @ 511                 | 0008  | –      | –      | –      | –    |
| globalbandglobal      |       165 | GlobalBAndGlobal_Trigger @ 571 | 0008  | –      | –      | –      | –    |
| globalbandglobalexact |       166 | GlobalBAndGlobalExact @ 583    | 0008  | –      | –      | –      | –    |
| globalbitglobal       |       167 | GlobalBitGlobal_Trigger @ 595  | 0008  | –      | –      | 0x40A6 | –    |
| globalequalsglobal    |       168 | GlobalsEqual @ 741             | 0008  | –      | –      | –      | –    |
| globalgt              |       169 | GlobalGT @ 708                 | 0008  | 0x4034 | 0x4034 | 0x4034 | All  |
| globalgtglobal        |       170 | GlobalGTGlobal @ 729           | 0008  | –      | –      | –      | –    |
| globallt              |       171 | GlobalLT @ 693                 | 0008  | 0x4035 | 0x4035 | 0x4035 | All  |
| globalltglobal        |       172 | GlobalLTGlobal @ 717           | 0008  | –      | –      | –      | –    |
| globalorglobal        |       173 | GlobalOrGlobal_Trigger @ 546   | 0008  | –      | –      | –      | –    |
| globalsequal          |       174 | GlobalsEqual @ 741             | 0000  | –      | 0x4098 | –      | All  |
| globalsgt             |       175 | GlobalsGT @ 748                | 0000  | –      | 0x4099 | –      | All  |
| globalslt             |       176 | GlobalsLT @ 755                | 0000  | –      | 0x409A | –      | All  |
| globaltimerexact      |       177 | GlobalTimerExact @ 813         | 0000  | 0x403F | 0x403F | 0x403F | All  |
| globaltimerexpired    |       178 | GlobalTimerExpired @ 822       | 0000  | 0x4040 | 0x4040 | 0x4040 | All  |
| globaltimernotexpired |       179 | GlobalTimerNotExpired @ 834    | 0000  | 0x4041 | 0x4041 | 0x4041 | All  |
| globaltimerstarted    |       180 | GlobalTimerStarted @ 844       | 0000  | –      | –      | –      | –    |
| gt                    |       181 | GT @ 4672                      | 0000  | –      | –      | –      | –    |

## H

| Name                     | Link line | Handler @ line                  | Flags | BG1    | BG2    | IWD    | Base |
| ------------------------ | --------: | ------------------------------- | ----- | ------ | ------ | ------ | ---- |
| happiness                |       182 | Happiness @ 91                  | 0000  | 0x4065 | 0x4065 | 0x4065 | All  |
| happinessgt              |       183 | HappinessGT @ 97                | 0000  | 0x4066 | 0x4066 | 0x4066 | All  |
| happinesslt              |       184 | HappinessLT @ 103               | 0000  | 0x4067 | 0x4067 | 0x4067 | All  |
| harmlessclosed           |       185 | HarmlessClosed @ 1768           | 0000  | –      | –      | –      | –    |
| harmlessentered          |       186 | HarmlessEntered @ 1784          | 0000  | –      | –      | –      | –    |
| harmlessopened           |       187 | HarmlessOpened @ 1757           | 0000  | –      | –      | –      | –    |
| hasbounceeffects         |       188 | HasBounceEffects @ 4167         | 0000  | –      | 0x40B0 | –      | All  |
| hasdlc                   |       189 | HasDLC @ 4329                   | 0000  | –      | –      | –      | EE   |
| hasimmunityeffects       |       190 | HasImmunityEffects @ 4179       | 0000  | –      | 0x40B1 | –      | All  |
| hasinnateability         |       191 | HasInnateAbility @ 1264         | 0000  | –      | –      | –      | –    |
| hasitem                  |       192 | HasItem @ 1049                  | 0000  | 0x4061 | 0x4061 | 0x4061 | All  |
| hasitemcategory          |       193 | HasItemCategory @ 4709          | 0000  | –      | –      | –      | EE   |
| hasitemequiped           |       194 | HasItemEquipped @ 1155          | 0000  | –      | 0x407F | –      | All  |
| hasitemequipedreal       |       195 | HasItemEquippedReal @ 1180      | 0000  | –      | 0x40C2 | –      | All  |
| hasitemequipped          |       196 | HasItemEquipped @ 1155          | 0000  | –      | –      | –      | –    |
| hasitemequippedreal      |       197 | HasItemEquippedReal @ 1180      | 0000  | –      | –      | –      | –    |
| hasiteminslot            |       198 | HasItemSlot @ 1110              | 0000  | –      | –      | –      | –    |
| hasitemslot              |       199 | HasItemSlot @ 1110              | 0000  | –      | 0x40B2 | –      | All  |
| hasitemtype              |       200 | HasItem @ 1049                  | 0000  | –      | –      | –      | –    |
| hasitemtypeslot          |       201 | HasItemTypeSlot @ 1128          | 0000  | –      | –      | –      | –    |
| hasweaponequiped         |       202 | HasWeaponEquipped @ 3702        | 0000  | 0x4064 | 0x4064 | 0x4064 | All  |
| hasweaponequipped        |       203 | HasWeaponEquipped @ 3702        | 0000  | –      | –      | –      | –    |
| haveanyspells            |       204 | HaveAnySpells @ 1298            | 0000  | 0x4032 | 0x4032 | 0x4032 | All  |
| haveknownspell           |       205 | KnowSpell @ 1338                | 0000  | –      | –      | –      | EE   |
| haveknownspellres        |       206 | KnowSpell @ 1338                | 0000  | –      | –      | –      | –    |
| havespell                |       207 | HaveSpell @ 1278                | 0000  | 0x4031 | 0x4031 | 0x4031 | All  |
| havespellparty           |       208 | HaveSpellParty @ 1313           | 0000  | –      | 0x40DA | –      | EE   |
| havespellres             |       209 | HaveSpell @ 1278                | 0000  | –      | 0x4031 | –      | –    |
| haveusableweapon         |       210 | OutOfAmmo @ 3664                | 0000  | –      | –      | –      | –    |
| haveusableweaponequipped |       211 | HaveUsableWeaponEquipped @ 3686 | 0000  | –      | –      | –      | –    |
| heard                    |       212 | Heard @ 3425                    | 0000  | –      | –      | –      | All  |
| help                     |       213 | Help_Trigger @ 3509             | 0000  | 0x0003 | 0x0003 | 0x0003 | All  |
| helpex                   |       214 | HelpEX @ 3450                   | 0000  | –      | –      | 0x40A8 | –    |
| hitby                    |       215 | HitBy @ 3420                    | 0000  | 0x0020 | 0x0020 | 0x0020 | All  |
| hotkey                   |       216 | HotKey @ 3297                   | 0000  | 0x0021 | 0x0021 | 0x0021 | All  |
| hp                       |       217 | HP @ 1938                       | 0000  | 0x4010 | 0x4010 | 0x4010 | All  |
| hpgt                     |       218 | HPGT @ 1953                     | 0000  | 0x4011 | 0x4011 | 0x4011 | All  |
| hplost                   |       219 | HPLost @ 2027                   | 0000  | –      | –      | –      | –    |
| hplostgt                 |       220 | HPLostGT @ 2042                 | 0000  | –      | –      | –      | –    |
| hplostlt                 |       221 | HPLostLT @ 2057                 | 0000  | –      | –      | –      | –    |
| hplt                     |       222 | HPLT @ 1968                     | 0000  | 0x4012 | 0x4012 | 0x4012 | All  |
| hppercent                |       223 | HPPercent @ 2072                | 0000  | 0x402C | 0x402C | 0x402C | All  |
| hppercentgt              |       224 | HPPercentGT @ 2085              | 0000  | 0x402E | 0x402E | 0x402E | All  |
| hppercentlt              |       225 | HPPercentLT @ 2098              | 0000  | 0x402D | 0x402D | 0x402D | All  |

## I

| Name                          | Link line | Handler @ line                       | Flags | BG1    | BG2    | IWD    | Base |
| ----------------------------- | --------: | ------------------------------------ | ----- | ------ | ------ | ------ | ---- |
| ifvalidforpartydialog         |       226 | IsValidForPartyDialog @ 270          | 0000  | –      | 0x40A8 | –      | EE   |
| ifvalidforpartydialogue       |       227 | IsValidForPartyDialog @ 270          | 0000  | –      | 0x40A8 | –      | –    |
| immunetospelllevel            |       228 | ImmuneToSpellLevel @ 4477            | 0000  | –      | –      | –      | EE   |
| inactivearea                  |       229 | InActiveArea @ 2919                  | 0000  | –      | 0x40A0 | –      | All  |
| incutscenemode                |       230 | InCutSceneMode @ 3076                | 0000  | –      | –      | –      | –    |
| ini                           |       231 | INI @ 4775                           | 0000  | –      | –      | –      | EE   |
| inline                        |       232 | InLine @ 1593                        | 0000  | –      | 0x4092 | –      | All  |
| inmyarea                      |       233 | InMyArea @ 2931                      | 0000  | –      | 0x40CB | –      | All  |
| inmygroup                     |       234 | InMyGroup @ 4098                     | 0000  | –      | 0x40B4 | –      | All  |
| inparty                       |       235 | InParty @ 327                        | 0000  | 0x4043 | 0x4043 | 0x4043 | All  |
| inpartyallowdead              |       236 | InPartyAllowDead @ 332               | 0000  | –      | 0x40D3 | –      | All  |
| inpartyslot                   |       237 | InPartySlot @ 337                    | 0000  | –      | 0x4090 | –      | All  |
| internal                      |       238 | Internal @ 3155                      | 0000  | –      | –      | 0x40A0 | –    |
| internalgt                    |       239 | InternalGT @ 3170                    | 0000  | –      | –      | 0x40A1 | –    |
| internallt                    |       240 | InternalLT @ 3185                    | 0000  | –      | –      | 0x40A2 | –    |
| interactingwith               |       241 | InteractingWith @ 3322               | 0000  | 0x4062 | 0x4062 | 0x4062 | All  |
| intrap                        |       242 | InTrap @ 412                         | 0000  | –      | –      | –      | –    |
| inventoryfull                 |       243 | InventoryFull @ 1250                 | 0000  | –      | 0x40C1 | –      | All  |
| inview                        |       244 | LOS @ 2403                           | 0000  | –      | –      | –      | –    |
| inwatcherskeep                |       245 | AreaStartsWith @ 2872                | 0000  | –      | 0x40DB | –      | –    |
| inweaponrange                 |       246 | InWeaponRange @ 3635                 | 0000  | 0x4063 | 0x4063 | 0x4063 | All  |
| isaclown                      |       247 | IsAClown @ 357                       | 0000  | –      | –      | –      | –    |
| isactive                      |       248 | IsActive @ 381                       | 0000  | –      | 0x40BD | –      | All  |
| isanimationid                 |       249 | AnimationID @ 3246                   | 0000  | –      | –      | –      | –    |
| iscreatureareaflag            |       250 | IsCreatureAreaFlag @ 3776            | 0000  | –      | –      | –      | –    |
| iscreaturehiddeninshadows     |       251 | IsCreatureHiddenInShadows @ 3941     | 0000  | –      | –      | –      | –    |
| isfacingobject                |       252 | IsFacingObject @ 3388                | 0000  | –      | –      | –      | –    |
| isfacingsavedrotation         |       253 | IsFacingSavedRotation @ 3374         | 0000  | –      | –      | –      | –    |
| isforcedrandomencounteractive |       254 | IsForcedRandomEncounterActive @ 4844 | 0000  | –      | –      | –      | EE   |
| isgabber                      |       255 | IsGabber @ 366                       | 0000  | –      | 0x40BC | –      | All  |
| isheartoffurymodeon           |       256 | NightmareModeOn @ 3555               | 0000  | –      | –      | –      | –    |
| isinguardianmantle            |       257 | IsInGuardianMantle @ 4153            | 0000  | –      | –      | –      | –    |
| islocked                      |       258 | IsLocked @ 2673                      | 0000  | –      | –      | –      | –    |
| isextendednight               |       259 | IsExtendedNight @ 2953               | 0000  | –      | –      | –      | –    |
| ismarkedspell                 |       260 | IsMarkedSpell @ 2372                 | 0000  | –      | –      | –      | –    |
| isoverme                      |       261 | IsOverMe @ 1789                      | 0000  | 0x407D | 0x407D | 0x407D | All  |
| ispathcriticalobject          |       262 | IsPathCriticalObject @ 3790          | 0000  | –      | –      | –      | –    |
| isplayernumber                |       263 | IsPlayerNumber @ 3736                | 0000  | –      | –      | –      | –    |
| isrotation                    |       264 | IsRotation @ 3358                    | 0000  | –      | –      | –      | –    |
| isscriptname                  |       265 | CalledByName @ 3220                  | 0000  | –      | –      | –      | –    |
| isspelltargetvalid            |       266 | IsSpellTargetValid @ 2315            | 0000  | –      | –      | –      | –    |
| isteambiton                   |       267 | IsTeamBitOn @ 243                    | 0000  | –      | –      | –      | –    |
| istouchgui                    |       268 | IsTouchGUI @ 4322                    | 0000  | –      | –      | –      | EE   |
| isvalidforpartydialog         |       269 | IsValidForPartyDialog @ 270          | 0000  | –      | 0x40A8 | –      | D    |
| isvalidforpartydialogue       |       270 | IsValidForPartyDialog @ 270          | 0000  | –      | 0x40A8 | –      | –    |
| isweaponranged                |       271 | IsWeaponRanged @ 4032                | 0000  | –      | –      | 0x40A4 | EE   |
| isweather                     |       272 | IsWeather @ 3955                     | 0000  | –      | –      | –      | –    |
| itemisidentified              |       273 | ItemIsIdentified @ 1088              | 0000  | –      | –      | –      | –    |

## J

| Name  | Link line | Handler @ line | Flags | BG1    | BG2    | IWD    | Base |
| ----- | --------: | -------------- | ----- | ------ | ------ | ------ | ---- |
| joins |       274 | Joins @ 3525   | 0000  | 0x0004 | 0x0004 | 0x0004 | All  |

## K

| Name      | Link line | Handler @ line   | Flags | BG1    | BG2    | IWD    | Base |
| --------- | --------: | ---------------- | ----- | ------ | ------ | ------ | ---- |
| killed    |       275 | Killed @ 1903    | 0000  | 0x004B | 0x004B | 0x004B | All  |
| kit       |       276 | Kit @ 457        | 0000  | –      | 0x40BB | –      | All  |
| knowspell |       277 | KnowSpell @ 1338 | 0000  | –      | –      | –      | –    |

## L

| Name               | Link line | Handler @ line                  | Flags | BG1    | BG2    | IWD    | Base |
| ------------------ | --------: | ------------------------------- | ----- | ------ | ------ | ------ | ---- |
| lastmarkedobject   |       278 | LastMarkedObject_Trigger @ 3435 | 0000  | –      | –      | –      | –    |
| lastpersontalkedto |       279 | LastPersonTalkedTo @ 3341       | 0000  | –      | –      | –      | –    |
| leaves             |       280 | Leaves @ 3530                   | 0000  | 0x0005 | 0x0005 | 0x0005 | All  |
| level              |       281 | Level @ 2690                    | 0000  | –      | 0x4094 | –      | All  |
| levelgt            |       282 | LevelGT @ 2733                  | 0000  | –      | 0x4095 | –      | All  |
| levelinclass       |       283 | LevelInClass @ 2722             | 0000  | –      | –      | –      | –    |
| levelinclassgt     |       284 | LevelInClassGT @ 2755           | 0000  | –      | –      | –      | –    |
| levelinclasslt     |       285 | LevelInClassLT @ 2788           | 0000  | –      | –      | –      | –    |
| levellt            |       286 | LevelLT @ 2766                  | 0000  | –      | 0x4096 | –      | All  |
| levelparty         |       287 | LevelParty @ 3022               | 0000  | –      | 0x40D7 | –      | EE   |
| levelpartygt       |       288 | LevelPartyGT @ 3042             | 0000  | –      | 0x40D8 | –      | EE   |
| levelpartylt       |       289 | LevelPartyLT @ 3032             | 0000  | –      | 0x40D9 | –      | EE   |
| localsequal        |       290 | LocalsEqual @ 762               | 0000  | –      | 0x409B | –      | All  |
| localsgt           |       291 | LocalsGT @ 769                  | 0000  | –      | 0x409C | –      | All  |
| localslt           |       292 | LocalsLT @ 776                  | 0000  | –      | 0x409D | –      | All  |
| los                |       293 | LOS @ 2403                      | 0000  | 0x4013 | 0x4013 | 0x4013 | All  |
| lt                 |       294 | LT @ 4677                       | 0000  | –      | –      | –      | –    |

## M

| Name             | Link line | Handler @ line        | Flags | BG1    | BG2    | IWD    | Base |
| ---------------- | --------: | --------------------- | ----- | ------ | ------ | ------ | ---- |
| modalstate       |       295 | ModalState @ 3920     | 0000  | –      | 0x40C9 | 0x40B1 | All  |
| modalstateobject |       296 | ModalState @ 3920     | 0000  | –      | –      | –      | EE   |
| morale           |       297 | Morale @ 2512         | 0000  | 0x4014 | 0x4014 | 0x4014 | All  |
| moralegt         |       298 | MoraleGT @ 2527       | 0000  | 0x4015 | 0x4015 | 0x4015 | All  |
| moralelt         |       299 | MoraleLT @ 2542       | 0000  | 0x4016 | 0x4016 | 0x4016 | All  |
| movementrate     |       300 | MovementRate @ 4351   | 0000  | –      | –      | –      | –    |
| movementrategt   |       301 | MovementRateGT @ 4366 | 0000  | –      | –      | –      | –    |
| movementratelt   |       302 | MovementRateLT @ 4381 | 0000  | –      | –      | –      | –    |

## N

| Name                       | Link line | Handler @ line                    | Flags | BG1    | BG2    | IWD    | Base |
| -------------------------- | --------: | --------------------------------- | ----- | ------ | ------ | ------ | ---- |
| name                       |       303 | CalledByName @ 3220               | 0000  | –      | 0x40A5 | –      | All  |
| namelessbitthedust         |       304 | NamelessBitTheDust @ 1898         | 0000  | –      | –      | –      | –    |
| nearbydialog               |       305 | NearbyDialog @ 260                | 0000  | –      | –      | –      | –    |
| nearbydialogue             |       306 | NearbyDialog @ 260                | 0000  | –      | –      | –      | –    |
| nearlocation               |       307 | NearLocation @ 1645               | 0000  | –      | –      | 0x40A9 | EE   |
| nearsavedlocation          |       308 | NearSavedLocation @ 1671          | 0000  | –      | –      | 0x4099 | EE   |
| nexttriggerobject          |       309 | –                                 | 0020  | –      | –      | –      | –    |
| nightmaremodeon            |       310 | NightmareModeOn @ 3555            | 0000  | –      | –      | 0x40AE | EE   |
| notstatecheck              |       311 | NotStateCheck @ 2606              | 0000  | 0x4038 | 0x4038 | 0x4038 | All  |
| nulldialog                 |       312 | NullDialog @ 3201                 | 0000  | –      | –      | –      | –    |
| nulldialogue               |       313 | NullDialog @ 3201                 | 0000  | –      | –      | –      | –    |
| numberoftimestalkedto      |       314 | NumTimesTalkedTo @ 1359           | 0000  | 0x4039 | 0x4039 | 0x4039 | EE   |
| numbouncingspelllevel      |       315 | NumBouncingSpellLevel @ 4453      | 0000  | –      | –      | –      | –    |
| numbouncingspelllevelgt    |       316 | NumBouncingSpellLevelGT @ 4459    | 0000  | –      | –      | –      | –    |
| numbouncingspelllevellt    |       317 | NumBouncingSpellLevelLT @ 4465    | 0000  | –      | –      | –      | –    |
| numcreature                |       318 | NumCreatures @ 2416               | 0000  | 0x4028 | 0x4028 | 0x4028 | All  |
| numcreaturegt              |       319 | NumCreaturesGT @ 2467             | 0000  | 0x402A | 0x402A | 0x402A | All  |
| numcreaturelt              |       320 | NumCreaturesLT @ 2443             | 0000  | 0x4029 | 0x4029 | 0x4029 | All  |
| numcreaturesatmylevel      |       321 | NumCreaturesAtMyLevel @ 2426      | 0000  | –      | –      | –      | –    |
| numcreaturesgtmylevel      |       322 | NumCreaturesGTMyLevel @ 2474      | 0000  | –      | –      | –      | –    |
| numcreaturesltmylevel      |       323 | NumCreaturesLTMyLevel @ 2450      | 0000  | –      | –      | –      | –    |
| numcreaturevsparty         |       324 | NumCreatureVsParty @ 2491         | 0000  | –      | 0x4080 | –      | All  |
| numcreaturevspartygt       |       325 | NumCreatureVsPartyGT @ 2498       | 0000  | –      | 0x4082 | –      | All  |
| numcreaturevspartylt       |       326 | NumCreatureVsPartyLT @ 2505       | 0000  | –      | 0x4081 | –      | All  |
| numdead                    |       327 | NumDead @ 628                     | 0000  | 0x4071 | 0x4071 | 0x4071 | All  |
| numdeadgt                  |       328 | NumDeadGT @ 642                   | 0000  | 0x4072 | 0x4072 | 0x4072 | All  |
| numdeadlt                  |       329 | NumDeadLT @ 656                   | 0000  | 0x4073 | 0x4073 | 0x4073 | All  |
| numimmunetospelllevel      |       330 | NumImmuneToSpellLevel @ 4493      | 0000  | –      | –      | –      | –    |
| numimmunetospelllevelgt    |       331 | NumImmuneToSpellLevelGT @ 4499    | 0000  | –      | –      | –      | –    |
| numimmunetospelllevellt    |       332 | NumImmuneToSpellLevelLT @ 4505    | 0000  | –      | –      | –      | –    |
| numinparty                 |       333 | PartyCountEQ @ 2992               | 0000  | 0x406A | 0x406A | 0x406A | All  |
| numinpartyalive            |       334 | PartyCountAliveEQ @ 3007          | 0000  | –      | 0x40B8 | –      | All  |
| numinpartyalivegt          |       335 | PartyCountAliveGT @ 3017          | 0000  | –      | 0x40B9 | –      | All  |
| numinpartyalivelt          |       336 | PartyCountAliveLT @ 3012          | 0000  | –      | 0x40BA | –      | All  |
| numinpartygt               |       337 | PartyCountGT @ 3002               | 0000  | 0x406B | 0x406B | 0x406B | All  |
| numinpartylt               |       338 | PartyCountLT @ 2997               | 0000  | 0x406C | 0x406C | 0x406C | All  |
| numitems                   |       339 | NumItems @ 957                    | 0000  | 0x4077 | 0x4077 | 0x4077 | All  |
| numitemsgt                 |       340 | NumItemsGT @ 963                  | 0000  | 0x4078 | 0x4078 | 0x4078 | All  |
| numitemslt                 |       341 | NumItemsLT @ 969                  | 0000  | 0x4079 | 0x4079 | 0x4079 | All  |
| numitemsparty              |       342 | NumItemsParty @ 894               | 0000  | 0x407A | 0x407A | 0x407A | All  |
| numitemspartygt            |       343 | NumItemsPartyGT @ 907             | 0000  | 0x407B | 0x407B | 0x407B | All  |
| numitemspartylt            |       344 | NumItemsPartyLT @ 920             | 0000  | 0x407C | 0x407C | 0x407C | All  |
| numkilledbyparty           |       345 | NumKilledByParty @ 4791           | 0000  | –      | –      | –      | EE   |
| numkilledbypartygt         |       346 | NumKilledByPartyGT @ 4799         | 0000  | –      | –      | –      | EE   |
| numkilledbypartylt         |       347 | NumKilledByPartyLT @ 4807         | 0000  | –      | –      | –      | EE   |
| nummirrorimages            |       348 | NumMirrorImages @ 4397            | 0000  | –      | –      | –      | –    |
| nummirrorimagesgt          |       349 | NumMirrorImagesGT @ 4408          | 0000  | –      | –      | –      | –    |
| nummirrorimageslt          |       350 | NumMirrorImagesLT @ 4419          | 0000  | –      | –      | –      | –    |
| numtimesinteracted         |       351 | NumTimesInteracted @ 1401         | 0000  | 0x4059 | 0x4059 | 0x4059 | All  |
| numtimesinteractedgt       |       352 | NumTimesInteractedGT @ 1418       | 0000  | 0x405A | 0x405A | 0x405A | All  |
| numtimesinteractedlt       |       353 | NumTimesInteractedLT @ 1435       | 0000  | 0x405B | 0x405B | 0x405B | All  |
| numtimesinteractedobject   |       354 | NumTimesInteractedObject @ 1456   | 0000  | –      | –      | –      | –    |
| numtimesinteractedobjectgt |       355 | NumTimesInteractedObjectGT @ 1472 | 0000  | –      | –      | –      | –    |
| numtimesinteractedobjectlt |       356 | NumTimesInteractedObjectLT @ 1488 | 0000  | –      | –      | –      | –    |
| numtimestalkedto           |       357 | NumTimesTalkedTo @ 1359           | 0000  | 0x4039 | 0x4039 | 0x4039 | D    |
| numtimestalkedtogt         |       358 | NumTimesTalkedToGT @ 1373         | 0000  | 0x403A | 0x403A | 0x403A | All  |
| numtimestalkedtolt         |       359 | NumTimesTalkedToLT @ 1387         | 0000  | 0x403B | 0x403B | 0x403B | All  |
| numtrappingspelllevel      |       360 | NumTrappingSpellLevel @ 4541      | 0000  | –      | –      | –      | –    |
| numtrappingspelllevelgt    |       361 | NumTrappingSpellLevelGT @ 4558    | 0000  | –      | –      | –      | –    |
| numtrappingspelllevellt    |       362 | NumTrappingSpellLevelLT @ 4575    | 0000  | –      | –      | –      | –    |

## O

| Name                  | Link line | Handler @ line               | Flags | BG1    | BG2    | IWD    | Base |
| --------------------- | --------: | ---------------------------- | ----- | ------ | ------ | ------ | ---- |
| objectactionlistempty |       363 | ObjectActionListEmpty @ 1503 | 0000  | –      | 0x409E | –      | All  |
| objitemcounteq        |       364 | NumItems @ 957               | 0000  | –      | –      | –      | –    |
| objitemcountgt        |       365 | NumItemsGT @ 963             | 0000  | –      | –      | –      | –    |
| objitemcountlt        |       366 | NumItemsLT @ 969             | 0000  | –      | –      | –      | –    |
| oncreation            |       367 | OnCreation @ 858             | 0000  | 0x0036 | 0x0036 | 0x0036 | All  |
| onisland              |       368 | OnIsland @ 427               | 0000  | –      | –      | 0x40B0 | –    |
| onscreen              |       369 | OnScreen @ 3727              | 0000  | –      | 0x409F | –      | All  |
| opened                |       370 | Opened @ 1751                | 0000  | 0x0052 | 0x0052 | 0x0052 | All  |
| openfailed            |       371 | OpenFailed @ 1740            | 0000  | –      | –      | –      | –    |
| openstate             |       372 | OpenState @ 2645             | 0000  | 0x4076 | 0x4076 | 0x4076 | All  |
| or                    |       373 | Or @ 1699                    | 0000  | –      | 0x4089 | 0x4089 | All  |
| originalclass         |       374 | OriginalClass @ 4595         | 0000  | –      | –      | –      | EE   |
| outofammo             |       375 | OutOfAmmo @ 3664             | 0000  | 0x4058 | 0x4058 | 0x4058 | All  |
| ownsfloatermessage    |       376 | OwnsFloaterMessage @ 3067    | 0000  | –      | –      | –      | –    |

## P

| Name                   | Link line | Handler @ line                | Flags | BG1    | BG2    | IWD    | Base |
| ---------------------- | --------: | ----------------------------- | ----- | ------ | ------ | ------ | ---- |
| partycounteq           |       377 | PartyCountEQ @ 2992           | 0000  | –      | –      | –      | –    |
| partycountgt           |       378 | PartyCountGT @ 3002           | 0000  | –      | –      | –      | –    |
| partycountlt           |       379 | PartyCountLT @ 2997           | 0000  | –      | –      | –      | –    |
| partygold              |       380 | PartyGold @ 3052              | 0000  | 0x404E | 0x404E | 0x404E | All  |
| partygoldgt            |       381 | PartyGoldGT @ 3057            | 0000  | 0x404F | 0x404F | 0x404F | All  |
| partygoldlt            |       382 | PartyGoldLT @ 3062            | 0000  | 0x4050 | 0x4050 | 0x4050 | All  |
| partyhasitem           |       383 | PartyHasItem @ 1221           | 0000  | 0x4042 | 0x4042 | 0x4042 | All  |
| partyhasitemidentified |       384 | PartyHasItemIdentified @ 1236 | 0000  | –      | 0x40A9 | –      | All  |
| partyitemcounteq       |       385 | NumItemsParty @ 894           | 0000  | –      | –      | –      | –    |
| partyitemcountgt       |       386 | NumItemsPartyGT @ 907         | 0000  | –      | –      | –      | –    |
| partyitemcountlt       |       387 | NumItemsPartyLT @ 920         | 0000  | –      | –      | –      | –    |
| partylevelvs           |       388 | NumCreatureVsParty @ 2491     | 0000  | –      | –      | 0x40B8 | –    |
| partylevelvsgt         |       389 | NumCreatureVsPartyGT @ 2498   | 0000  | –      | –      | 0x40B9 | –    |
| partylevelvslt         |       390 | NumCreatureVsPartyLT @ 2505   | 0000  | –      | –      | 0x40C0 | –    |
| partymemberdied        |       391 | PartyMemberDied @ 1893        | 0000  | –      | 0x0088 | –      | All  |
| partyrested            |       392 | PartyRested @ 4027            | 0000  | –      | 0x0093 | –      | All  |
| pccanseepoint          |       393 | PCCanSeePoint @ 3752          | 0000  | –      | –      | –      | –    |
| pcinstore              |       394 | PCInStore @ 3716              | 0000  | –      | –      | –      | –    |
| personalspacedistance  |       395 | PersonalSpaceDistance @ 1532  | 0000  | –      | 0x40B3 | –      | All  |
| picklockfailed         |       396 | PickLockFailed @ 1735         | 0000  | 0x0060 | 0x0060 | 0x0060 | All  |
| pickpocketfailed       |       397 | PickpocketFailed @ 1730       | 0000  | 0x005D | 0x005D | 0x005D | All  |
| proficiency            |       398 | Proficiency @ 3084            | 0000  | –      | –      | –      | EE   |
| proficiencygt          |       399 | ProficiencyGT @ 3096          | 0000  | –      | –      | –      | EE   |
| proficiencylt          |       400 | ProficiencyLT @ 3108          | 0000  | –      | –      | –      | EE   |

## R

| Name                      | Link line | Handler @ line                  | Flags | BG1    | BG2    | IWD    | Base |
| ------------------------- | --------: | ------------------------------- | ----- | ------ | ------ | ------ | ---- |
| race                      |       401 | Race @ 1908                     | 0000  | 0x4017 | 0x4017 | 0x4017 | All  |
| randomnum                 |       402 | RandomNum @ 2621                | 0000  | 0x4047 | 0x4047 | 0x4047 | All  |
| randomnumgt               |       403 | RandomNumGT @ 2629              | 0000  | 0x4048 | 0x4048 | 0x4048 | All  |
| randomnumlt               |       404 | RandomNumLT @ 2637              | 0000  | 0x4049 | 0x4049 | 0x4049 | All  |
| randomstatcheck           |       405 | RandomStatCheck @ 3997          | 0000  | –      | –      | –      | –    |
| range                     |       406 | Range @ 1545                    | 0000  | 0x4018 | 0x4018 | 0x4018 | All  |
| reaction                  |       407 | Reaction @ 40                   | 0000  | 0x403C | 0x403C | 0x403C | All  |
| reactiongt                |       408 | ReactionGT @ 57                 | 0000  | 0x403D | 0x403D | 0x403D | All  |
| reactionlt                |       409 | ReactionLT @ 74                 | 0000  | 0x403E | 0x403E | 0x403E | All  |
| realglobaltimerexact      |       410 | RealGlobalTimerExact @ 783      | 0000  | –      | 0x40B5 | –      | All  |
| realglobaltimerexpired    |       411 | RealGlobalTimerExpired @ 795    | 0000  | –      | 0x40B6 | –      | All  |
| realglobaltimernotexpired |       412 | RealGlobalTimerNotExpired @ 804 | 0000  | –      | 0x40B7 | –      | All  |
| receivedorder             |       413 | ReceivedOrder @ 3520            | 0000  | 0x0006 | 0x0006 | 0x0006 | All  |
| reputation                |       414 | Reputation @ 111                | 0000  | 0x4019 | 0x4019 | 0x4019 | All  |
| reputationgt              |       415 | ReputationGT @ 121              | 0000  | 0x401A | 0x401A | 0x401A | All  |
| reputationlt              |       416 | ReputationLT @ 131              | 0000  | 0x401B | 0x401B | 0x401B | All  |
| reserved                  |       417 | –                               | 0000  | –      | –      | –      | –    |
| reserved1                 |       418 | –                               | 0000  | –      | –      | –      | –    |
| reserved2                 |       419 | –                               | 0000  | –      | –      | –      | –    |
| reserved3                 |       420 | –                               | 0000  | –      | –      | –      | –    |
| reset                     |       421 | Reset @ 4908                    | 0000  | 0x0055 | 0x0055 | 0x0055 | All  |

## S

| Name                | Link line | Handler @ line                | Flags | BG1    | BG2    | IWD    | Base |
| ------------------- | --------: | ----------------------------- | ----- | ------ | ------ | ------ | ---- |
| said                |       422 | False @ 1526                  | 0000  | 0x0007 | 0x0007 | 0x0007 | All  |
| school              |       423 | School @ 440                  | 0000  | –      | –      | 0x40A3 | –    |
| secretdoordetected  |       424 | SecretDoorDetected @ 4850     | 0000  | –      | –      | –      | EE   |
| see                 |       425 | See @ 2387                    | 0000  | 0x401C | 0x401C | 0x401C | All  |
| sequence            |       426 | Sequence @ 4047               | 0000  | –      | –      | 0x40AF | –    |
| setlastmarkedobject |       427 | SetLastMarkedObject @ 2279    | 0000  | –      | –      | –      | –    |
| setmarkedspell      |       428 | SetMarkedSpell_Trigger @ 2353 | 0000  | –      | –      | –      | –    |
| setspelltarget      |       429 | SetSpellTarget @ 2296         | 0000  | –      | –      | –      | –    |
| specifics           |       430 | Specifics @ 493               | 0000  | 0x401D | 0x401D | 0x401D | All  |
| spellcast           |       431 | SpellCast @ 4226              | 0000  | –      | 0x0091 | –      | All  |
| spellcastinnate     |       432 | SpellCastInnate @ 4236        | 0000  | –      | 0x00A7 | –      | All  |
| spellcastonme       |       433 | SpellCastOnMe @ 4241          | 0000  | –      | 0x00A1 | –      | All  |
| spellcastpriest     |       434 | SpellCastPriest @ 4231        | 0000  | –      | 0x00A6 | –      | All  |
| statecheck          |       435 | StateCheck @ 2576             | 0000  | 0x4037 | 0x4037 | 0x4037 | All  |
| stealfailed         |       436 | StealFailed @ 1725            | 0000  | 0x005E | 0x005E | 0x005E | All  |
| storehasitem        |       437 | StoreHasItem @ 1040           | 0000  | –      | –      | –      | –    |
| storymodeon         |       438 | StoryModeOn @ 3572            | 0000  | –      | –      | –      | EE   |
| stuffglobalrandom   |       439 | StuffGlobalRandom @ 3763      | 0000  | –      | –      | –      | –    |
| subrace             |       440 | SubRace @ 221                 | 0000  | –      | –      | –      | –    |
| summoned            |       441 | Summoned @ 4898               | 0000  | –      | 0x0097 | –      | All  |
| summoninglimit      |       442 | SummoningLimit @ 863          | 0000  | –      | –      | 0x40B2 | –    |
| summoninglimitgt    |       443 | SummoningLimitGT @ 873        | 0000  | –      | –      | 0x40B3 | –    |
| summoninglimitlt    |       444 | SummoningLimitLT @ 883        | 0000  | –      | –      | 0x40B4 | –    |
| switch              |       445 | Switch @ 4891                 | 0000  | –      | –      | –      | EE   |
| systemvariable      |       446 | SystemVariable_Trigger @ 4201 | 0000  | –      | –      | –      | –    |

## T

| Name                  | Link line | Handler @ line               | Flags | BG1    | BG2    | IWD    | Base |
| --------------------- | --------: | ---------------------------- | ----- | ------ | ------ | ------ | ---- |
| targetunreachable     |       447 | TargetUnreachable @ 2987     | 0000  | 0x0026 | 0x0026 | 0x0026 | All  |
| team                  |       448 | Team @ 210                   | 0000  | –      | –      | –      | –    |
| time                  |       449 | Time @ 3272                  | 0000  | 0x401E | 0x401E | 0x401E | All  |
| timegt                |       450 | TimeGT @ 3282                | 0000  | 0x4068 | 0x4068 | 0x4068 | All  |
| timelt                |       451 | TimeLT @ 3290                | 0000  | 0x4069 | 0x4069 | 0x4069 | All  |
| timeofday             |       452 | TimeOfDay @ 3975             | 0000  | 0x401F | 0x401F | 0x401F | All  |
| timeractive           |       453 | TimerActive @ 4082           | 0000  | –      | –      | 0x4097 | –    |
| timerexpired          |       454 | TimerExpired @ 4074          | 0000  | 0x0022 | 0x0022 | 0x0022 | All  |
| timestopcounter       |       455 | TimeStopCounter @ 4512       | 0000  | –      | –      | –      | –    |
| timestopcountergt     |       456 | TimeStopCounterGT @ 4517     | 0000  | –      | –      | –      | –    |
| timestopcounterlt     |       457 | TimeStopCounterLT @ 4522     | 0000  | –      | –      | –      | –    |
| timestopobject        |       458 | TimeStopObject @ 4528        | 0000  | –      | –      | –      | –    |
| tookdamage            |       459 | TookDamage @ 3415            | 0000  | –      | 0x00CC | –      | All  |
| totalitemcnt          |       460 | TotalItemCnt @ 933           | 0000  | –      | –      | 0x40B5 | –    |
| totalitemcntexclude   |       461 | TotalItemCntExclude @ 945    | 0000  | –      | –      | 0x40C1 | –    |
| totalitemcntexcludegt |       462 | TotalItemCntExcludeGT @ 987  | 0000  | –      | –      | 0x40C2 | –    |
| totalitemcntexcludelt |       463 | TotalItemCntExcludeLT @ 1011 | 0000  | –      | –      | 0x40C3 | –    |
| totalitemcntgt        |       464 | TotalItemCntGT @ 975         | 0000  | –      | –      | 0x40B6 | –    |
| totalitemcntlt        |       465 | TotalItemCntLT @ 999         | 0000  | –      | –      | 0x40B7 | –    |
| traptriggered         |       466 | TrapTriggered @ 3317         | 0000  | –      | 0x0087 | –      | All  |
| trigger               |       467 | TriggerTrigger @ 1704        | 0000  | 0x0024 | 0x0024 | 0x0024 | All  |
| triggerclick          |       468 | Clicked @ 1714               | 0000  | –      | –      | –      | –    |
| triggersetglobal      |       469 | TriggerSetGlobal @ 612       | 0000  | –      | –      | –      | –    |
| true                  |       470 | True @ 1351                  | 0000  | 0x4023 | 0x4023 | 0x4023 | All  |
| turnedby              |       471 | TurnedBy @ 4277              | 0000  | 0x0008 | 0x0008 | 0x0008 | All  |

## U

| Name                   | Link line | Handler @ line                | Flags | BG1    | BG2    | IWD    | Base |
| ---------------------- | --------: | ----------------------------- | ----- | ------ | ------ | ------ | ---- |
| unlocked               |       472 | Unlocked @ 1774               | 0000  | 0x0057 | 0x0057 | 0x0057 | All  |
| unselectablevariable   |       473 | UnselectableVariable @ 2799   | 0000  | 0x406D | 0x406D | 0x406D | All  |
| unselectablevariablegt |       474 | UnselectableVariableGT @ 2808 | 0000  | 0x406E | 0x406E | 0x406E | All  |
| unselectablevariablelt |       475 | UnselectableVariableLT @ 2817 | 0000  | 0x406F | 0x406F | 0x406F | All  |
| unusable               |       476 | Unusable @ 4130               | 0000  | 0x0009 | 0x0009 | 0x0009 | All  |
| usedexit               |       477 | UsedExit @ 4286               | 0000  | –      | –      | –      | –    |

## V

| Name   | Link line | Handler @ line | Flags | BG1 | BG2 | IWD | Base |
| ------ | --------: | -------------- | ----- | --- | --- | --- | ---- |
| vacant |       478 | Vacant @ 3616  | 0000  | –   | –   | –   | –    |

## W

| Name              | Link line | Handler @ line           | Flags | BG1 | BG2    | IWD | Base |
| ----------------- | --------: | ------------------------ | ----- | --- | ------ | --- | ---- |
| walkedtotrigger   |       479 | WalkedToTrigger @ 1709   | 0000  | –   | 0x00D6 | –   | EE   |
| wasindialog       |       480 | WasInDialog @ 853        | 0000  | –   | –      | –   | –    |
| weaponcandamage   |       481 | WeaponCanDamage @ 4764   | 0000  | –   | –      | –   | EE   |
| weaponeffectivevs |       482 | WeaponEffectiveVs @ 4750 | 0000  | –   | –      | –   | EE   |

## X

| Name | Link line | Handler @ line | Flags | BG1 | BG2    | IWD | Base |
| ---- | --------: | -------------- | ----- | --- | ------ | --- | ---- |
| xor  |       483 | Xor @ 619      | 0008  | –   | –      | –   | –    |
| xp   |       484 | XP @ 2111      | 0000  | –   | 0x40C3 | –   | All  |
| xpgt |       485 | XPGT @ 2125    | 0000  | –   | 0x40C4 | –   | All  |
| xplt |       486 | XPLT @ 2139    | 0000  | –   | 0x40C5 | –   | All  |
