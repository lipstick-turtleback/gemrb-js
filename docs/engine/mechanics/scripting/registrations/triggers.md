# Trigger registrations

[Oracle registration check](../../../../tests/scripting/registrations/triggers.test.js) · [Specification](../../index.md) · [Linking algorithm](../registrations.md) · [Trigger execution](../events.md)

Find the script spelling in the first column. The next two columns locate the registration in GemRB core/GameScript/GameScript.cpp and the handler definition in core/GameScript/Triggers.cpp. Numbers following @ are source lines. A dash in the handler column means a null function pointer. The table is not hand-maintained prose: [the registration check](../../../../tests/scripting/registrations/triggers.test.js) re-parses `GameScript.cpp`'s `triggernames[]`, the handler bodies in `Triggers.cpp`, `GameScript.h`'s flag macros and the IESDP trigger pages behind the classic columns, then fails on any renamed, inserted, removed or renumbered trigger row, on a handler that moved, on a flags cell that is not the static bit expression, and on a classic cell that the IESDP hex heading does not carry for that name. Use these source lines to find the implementation. File opcodes come from IDS.

Classic columns give IESDP numeric matches by name for BG1 TotS, BG2 ToB and IWD TotL. A dash means no exact match in the sampled source. Base lists installations where this specific registration wins at least one linked slot before GemRB overrides. **All** includes the BG2 demo and all three EEs. **EE** covers all three EEs. D = demo, B = BG:EE, S = BG2:EE and I = IWD:EE. A dash there can reflect a different alias, an unbound name or a null entry. See [coverage and limitations](../registrations.md#coverage-and-limitations).

Flags are static hexadecimal TF bits. 0008 requests string merging. Classic numbers retain 0x4000. See [trigger setup](../registrations.md#building-the-tables) for the condition, object and saved bits.

[A](#a) · [B](#b) · [C](#c) · [D](#d) · [E](#e) · [F](#f) · [G](#g) · [H](#h) · [I](#i) · [J](#j) · [K](#k) · [L](#l) · [M](#m) · [N](#n) · [O](#o) · [P](#p) · [R](#r) · [S](#s) · [T](#t) · [U](#u) · [V](#v) · [W](#w) · [X](#x)

## A

| Name                                            | Link line | Handler @ line             | Flags | BG1    | BG2    | IWD    | Base |
| ----------------------------------------------- | --------: | -------------------------- | ----- | ------ | ------ | ------ | ---- |
| actionlistempty                                 |        57 | ActionListEmpty @ 1507     | 0000  | 0x402B | 0x402B | 0x402B | All  |
| actuallyincombat                                |        58 | ActuallyInCombat @ 4081    | 0000  | –      | 0x40D5 | –      | EE   |
| acquired                                        |        59 | Acquired @ 1201            | 0000  | 0x0001 | 0x0001 | 0x0001 | All  |
| alignment                                       |        60 | Alignment @ 141            | 0000  | 0x400A | 0x400A | 0x400A | All  |
| allegiance                                      |        61 | Allegiance @ 156           | 0000  | 0x400B | 0x400B | 0x400B | All  |
| amiinwatcherskeeppleaseignorethelackofapostophe |        62 | AreaStartsWith @ 2862      | 0000  | –      | 0x40DB | –      | EE   |
| animstate                                       |        63 | AnimState @ 3250           | 0000  | –      | –      | –      | –    |
| anypconmap                                      |        64 | AnyPCOnMap @ 2895          | 0000  | –      | –      | –      | –    |
| anypcseesenemy                                  |        65 | AnyPCSeesEnemy @ 4107      | 0000  | –      | –      | –      | –    |
| areacheck                                       |        66 | AreaCheck @ 2816           | 0000  | –      | 0x407E | –      | All  |
| areacheckobject                                 |        67 | AreaCheckObject @ 2827     | 0000  | –      | 0x40D4 | –      | EE   |
| areacheckallegiance                             |        68 | AreaCheckAllegiance @ 4868 | 0000  | –      | –      | –      | EE   |
| areaflag                                        |        69 | AreaFlag @ 2956            | 0000  | –      | –      | –      | –    |
| arearestdisabled                                |        70 | AreaRestDisabled @ 2965    | 0000  | –      | –      | –      | –    |
| areatype                                        |        71 | AreaType @ 2934            | 0000  | –      | 0x4086 | –      | All  |
| assaltedby                                      |        72 | AttackedBy @ 3395          | 0000  | –      | –      | –      | –    |
| assign                                          |        73 | Assign @ 4620              | 0000  | –      | –      | –      | –    |
| atlocation                                      |        74 | AtLocation @ 1619          | 0000  | –      | –      | –      | –    |
| attackedby                                      |        75 | AttackedBy @ 3395          | 0000  | 0x0002 | 0x0002 | 0x0002 | All  |

## B

| Name               | Link line | Handler @ line            | Flags | BG1    | BG2    | IWD    | Base |
| ------------------ | --------: | ------------------------- | ----- | ------ | ------ | ------ | ---- |
| becamevisible      |        76 | BecameVisible @ 1868      | 0000  | 0x0033 | 0x0033 | 0x0033 | All  |
| beeninparty        |        77 | BeenInParty @ 4324        | 0000  | –      | –      | –      | EE   |
| bitcheck           |        78 | BitCheck @ 507            | 0008  | –      | –      | –      | EE   |
| bitcheckexact      |        79 | BitCheckExact @ 516       | 0008  | –      | –      | –      | –    |
| bitglobal          |        80 | BitGlobal_Trigger @ 530   | 0008  | –      | –      | 0x40A5 | –    |
| bouncingspelllevel |        81 | BouncingSpellLevel @ 4426 | 0000  | –      | –      | –      | –    |
| breakingpoint      |        82 | BreakingPoint @ 34        | 0000  | 0x005C | 0x005C | 0x005C | All  |
| buttondisabled     |        83 | ButtonDisabled @ 4855     | 0000  | –      | –      | –      | EE   |

## C

| Name                   | Link line | Handler @ line                | Flags | BG1    | BG2    | IWD    | Base |
| ---------------------- | --------: | ----------------------------- | ----- | ------ | ------ | ------ | ---- |
| calanderday            |        84 | CalendarDay @ 4237            | 0000  | –      | 0x40A2 | –      | All  |
| calendarday            |        85 | CalendarDay @ 4237            | 0000  | –      | –      | –      | –    |
| calanderdaygt          |        86 | CalendarDayGT @ 4247          | 0000  | –      | 0x40A3 | –      | All  |
| calendardaygt          |        87 | CalendarDayGT @ 4247          | 0000  | –      | –      | –      | –    |
| calanderdaylt          |        88 | CalendarDayLT @ 4257          | 0000  | –      | 0x40A4 | –      | All  |
| calendardaylt          |        89 | CalendarDayLT @ 4257          | 0000  | –      | –      | –      | –    |
| calledbyname           |        90 | CalledByName @ 3210           | 0000  | –      | –      | –      | –    |
| canequipranged         |        91 | CanEquipRanged @ 4819         | 0000  | –      | –      | –      | EE   |
| canturn                |        92 | CanTurn @ 4805                | 0000  | –      | –      | –      | EE   |
| chargecount            |        93 | ChargeCount @ 3795            | 0000  | –      | –      | –      | –    |
| charname               |        94 | CharName @ 3225               | 0000  | –      | 0x40BE | –      | All  |
| checkareadifflevel     |        95 | CheckAreaDiffLevel @ 3572     | 0000  | –      | –      | –      | –    |
| checkdoorflags         |        96 | CheckDoorFlags @ 3875         | 0000  | –      | –      | –      | –    |
| checkitemslot          |        97 | HasItemSlot @ 1106            | 0000  | –      | –      | –      | EE   |
| checkpartyaveragelevel |        98 | CheckPartyAverageLevel @ 3844 | 0000  | –      | –      | 0x40C4 | –    |
| checkpartylevel        |        99 | CheckPartyLevel @ 3835        | 0000  | –      | –      | 0x40AA | –    |
| checkskill             |       100 | CheckSkill @ 2143             | 0000  | –      | –      | –      | –    |
| checkskillgt           |       101 | CheckSkillGT @ 2184           | 0000  | –      | –      | –      | –    |
| checkskilllt           |       102 | CheckSkillLT @ 2226           | 0000  | –      | –      | –      | –    |
| checkspellstate        |       103 | CheckSpellState @ 2547        | 0000  | –      | –      | 0x40AD | EE   |
| checkstat              |       104 | CheckStat @ 2159              | 0000  | 0x4044 | 0x4044 | 0x4044 | All  |
| checkstatgt            |       105 | CheckStatGT @ 2200            | 0000  | 0x4045 | 0x4045 | 0x4045 | All  |
| checkstatlt            |       106 | CheckStatLT @ 2242            | 0000  | 0x4046 | 0x4046 | 0x4046 | All  |
| class                  |       107 | Class @ 172                   | 0000  | 0x400C | 0x400C | 0x400C | All  |
| classex                |       108 | ClassEx @ 187                 | 0000  | –      | –      | 0x4098 | –    |
| classlevel             |       109 | ClassLevel @ 2698             | 0000  | –      | –      | –      | EE   |
| classlevelgt           |       110 | ClassLevelGT @ 2734           | 0000  | –      | –      | –      | EE   |
| classlevellt           |       111 | ClassLevelLT @ 2767           | 0000  | –      | –      | –      | EE   |
| clicked                |       112 | Clicked @ 1704                | 0000  | 0x0070 | 0x0070 | 0x0070 | All  |
| closed                 |       113 | Closed @ 1753                 | 0000  | 0x0053 | 0x0053 | 0x0053 | All  |
| combatcounter          |       114 | CombatCounter @ 3292          | 0000  | –      | 0x4083 | –      | All  |
| combatcountergt        |       115 | CombatCounterGT @ 3297        | 0000  | –      | 0x4085 | –      | All  |
| combatcounterlt        |       116 | CombatCounterLT @ 3302        | 0000  | –      | 0x4084 | –      | All  |
| contains               |       117 | Contains @ 1020               | 0000  | 0x4075 | 0x4075 | 0x4075 | All  |
| currentammo            |       118 | CurrentAmmo @ 4676            | 0000  | –      | –      | –      | EE   |
| currentareais          |       119 | CurrentAreaIs @ 2845          | 0000  | –      | –      | –      | –    |
| cutscenebroken         |       120 | CutSceneBroken @ 4730         | 0000  | –      | –      | –      | EE   |
| creaturehidden         |       121 | CreatureHidden @ 1848         | 0000  | –      | –      | 0x40A7 | –    |
| creatureinarea         |       122 | AreaCheck @ 2816              | 0000  | –      | –      | –      | –    |

## D

| Name          | Link line | Handler @ line       | Flags | BG1    | BG2    | IWD    | Base |
| ------------- | --------: | -------------------- | ----- | ------ | ------ | ------ | ---- |
| damagetaken   |       123 | DamageTaken @ 1975   | 0000  | –      | 0x40CD | –      | All  |
| damagetakengt |       124 | DamageTakenGT @ 1989 | 0000  | –      | 0x40CE | –      | All  |
| damagetakenlt |       125 | DamageTakenLT @ 2003 | 0000  | –      | 0x40CF | –      | All  |
| dead          |       126 | Dead @ 1813          | 0000  | 0x4051 | 0x4051 | 0x4051 | All  |
| delay         |       127 | Delay @ 3955         | 0000  | 0x4027 | 0x4027 | 0x4027 | All  |
| detect        |       128 | Detect @ 2387        | 0000  | 0x4074 | 0x4074 | 0x4074 | All  |
| detected      |       129 | Detected @ 3420      | 0000  | 0x0054 | 0x0054 | 0x0054 | All  |
| die           |       130 | Die @ 1873           | 0000  | 0x0025 | 0x0025 | 0x0025 | All  |
| died          |       131 | Died @ 1878          | 0000  | 0x004A | 0x004A | 0x004A | All  |
| difficulty    |       132 | Difficulty @ 3579    | 0000  | –      | 0x40D0 | 0x40AB | All  |
| difficultygt  |       133 | DifficultyGT @ 3590  | 0000  | –      | 0x40D1 | –      | All  |
| difficultylt  |       134 | DifficultyLT @ 3597  | 0000  | –      | 0x40D2 | –      | All  |
| disarmed      |       135 | Disarmed @ 1709      | 0000  | 0x0056 | 0x0056 | 0x0056 | All  |
| disarmfailed  |       136 | DisarmFailed @ 1735  | 0000  | 0x005F | 0x005F | 0x005F | All  |

## E

| Name               | Link line | Handler @ line            | Flags | BG1    | BG2    | IWD    | Base |
| ------------------ | --------: | ------------------------- | ----- | ------ | ------ | ------ | ---- |
| e                  |       137 | E @ 4657                  | 0000  | –      | –      | –      | –    |
| entered            |       138 | Entered @ 1769            | 0000  | 0x004C | 0x004C | 0x004C | All  |
| entirepartyonmap   |       139 | EntirePartyOnMap @ 2881   | 0000  | –      | –      | –      | –    |
| exists             |       140 | Exists @ 343              | 0000  | 0x400D | 0x400D | 0x400D | All  |
| extendedstatecheck |       141 | ExtendedStateCheck @ 2581 | 0000  | –      | –      | 0x40AC | EE   |
| extraproficiency   |       142 | ExtraProficiency @ 3112   | 0000  | –      | –      | –      | –    |
| extraproficiencygt |       143 | ExtraProficiencyGT @ 3123 | 0000  | –      | –      | –      | –    |
| extraproficiencylt |       144 | ExtraProficiencyLT @ 3134 | 0000  | –      | –      | –      | –    |
| eval               |       145 | Eval @ 4648               | 0000  | –      | –      | –      | –    |

## F

| Name             | Link line | Handler @ line                  | Flags | BG1    | BG2    | IWD    | Base |
| ---------------- | --------: | ------------------------------- | ----- | ------ | ------ | ------ | ---- |
| faction          |       146 | Faction @ 198                   | 0000  | –      | –      | –      | –    |
| failedtoopen     |       147 | OpenFailed @ 1730               | 0000  | –      | –      | –      | –    |
| fallenpaladin    |       148 | FallenPaladin @ 3525            | 0000  | –      | 0x40C0 | –      | All  |
| fallenranger     |       149 | FallenRanger @ 3535             | 0000  | –      | 0x40BF | –      | All  |
| false            |       150 | False @ 1516                    | 0000  | 0x4030 | 0x4030 | 0x4030 | All  |
| forcemarkedspell |       151 | ForceMarkedSpell_Trigger @ 2351 | 0000  | –      | –      | –      | –    |
| frame            |       152 | Frame @ 3891                    | 0000  | –      | –      | –      | –    |

## G

| Name                  | Link line | Handler @ line                 | Flags | BG1    | BG2    | IWD    | Base |
| --------------------- | --------: | ------------------------------ | ----- | ------ | ------ | ------ | ---- |
| g                     |       153 | G_Trigger @ 666                | 0000  | –      | 0x40C6 | –      | All  |
| gender                |       154 | Gender @ 1913                  | 0000  | 0x404D | 0x404D | 0x404D | All  |
| general               |       155 | General @ 471                  | 0000  | 0x400E | 0x400E | 0x400E | All  |
| ggt                   |       156 | GGT_Trigger @ 698              | 0000  | –      | 0x40C7 | –      | All  |
| glt                   |       157 | GLT_Trigger @ 683              | 0000  | –      | 0x40C8 | –      | All  |
| global                |       158 | Global @ 672                   | 0008  | 0x400F | 0x400F | 0x400F | All  |
| globalandglobal       |       159 | GlobalAndGlobal_Trigger @ 555  | 0008  | –      | –      | –      | –    |
| globalband            |       160 | BitCheck @ 507                 | 0008  | –      | –      | –      | –    |
| globalbandglobal      |       161 | GlobalBAndGlobal_Trigger @ 567 | 0008  | –      | –      | –      | –    |
| globalbandglobalexact |       162 | GlobalBAndGlobalExact @ 579    | 0008  | –      | –      | –      | –    |
| globalbitglobal       |       163 | GlobalBitGlobal_Trigger @ 591  | 0008  | –      | –      | 0x40A6 | –    |
| globalequalsglobal    |       164 | GlobalsEqual @ 737             | 0008  | –      | –      | –      | –    |
| globalgt              |       165 | GlobalGT @ 704                 | 0008  | 0x4034 | 0x4034 | 0x4034 | All  |
| globalgtglobal        |       166 | GlobalGTGlobal @ 725           | 0008  | –      | –      | –      | –    |
| globallt              |       167 | GlobalLT @ 689                 | 0008  | 0x4035 | 0x4035 | 0x4035 | All  |
| globalltglobal        |       168 | GlobalLTGlobal @ 713           | 0008  | –      | –      | –      | –    |
| globalorglobal        |       169 | GlobalOrGlobal_Trigger @ 542   | 0008  | –      | –      | –      | –    |
| globalsequal          |       170 | GlobalsEqual @ 737             | 0000  | –      | 0x4098 | –      | All  |
| globalsgt             |       171 | GlobalsGT @ 744                | 0000  | –      | 0x4099 | –      | All  |
| globalslt             |       172 | GlobalsLT @ 751                | 0000  | –      | 0x409A | –      | All  |
| globaltimerexact      |       173 | GlobalTimerExact @ 809         | 0000  | 0x403F | 0x403F | 0x403F | All  |
| globaltimerexpired    |       174 | GlobalTimerExpired @ 818       | 0000  | 0x4040 | 0x4040 | 0x4040 | All  |
| globaltimernotexpired |       175 | GlobalTimerNotExpired @ 830    | 0000  | 0x4041 | 0x4041 | 0x4041 | All  |
| globaltimerstarted    |       176 | GlobalTimerStarted @ 840       | 0000  | –      | –      | –      | –    |
| gt                    |       177 | GT @ 4662                      | 0000  | –      | –      | –      | –    |

## H

| Name                     | Link line | Handler @ line                  | Flags | BG1    | BG2    | IWD    | Base |
| ------------------------ | --------: | ------------------------------- | ----- | ------ | ------ | ------ | ---- |
| happiness                |       178 | Happiness @ 91                  | 0000  | 0x4065 | 0x4065 | 0x4065 | All  |
| happinessgt              |       179 | HappinessGT @ 97                | 0000  | 0x4066 | 0x4066 | 0x4066 | All  |
| happinesslt              |       180 | HappinessLT @ 103               | 0000  | 0x4067 | 0x4067 | 0x4067 | All  |
| harmlessclosed           |       181 | HarmlessClosed @ 1758           | 0000  | –      | –      | –      | –    |
| harmlessentered          |       182 | HarmlessEntered @ 1774          | 0000  | –      | –      | –      | –    |
| harmlessopened           |       183 | HarmlessOpened @ 1747           | 0000  | –      | –      | –      | –    |
| hasbounceeffects         |       184 | HasBounceEffects @ 4157         | 0000  | –      | 0x40B0 | –      | All  |
| hasdlc                   |       185 | HasDLC @ 4319                   | 0000  | –      | –      | –      | EE   |
| hasimmunityeffects       |       186 | HasImmunityEffects @ 4169       | 0000  | –      | 0x40B1 | –      | All  |
| hasinnateability         |       187 | HaveSpell @ 1274                | 0000  | –      | –      | –      | –    |
| hasitem                  |       188 | HasItem @ 1045                  | 0000  | 0x4061 | 0x4061 | 0x4061 | All  |
| hasitemcategory          |       189 | HasItemCategory @ 4699          | 0000  | –      | –      | –      | EE   |
| hasitemequiped           |       190 | HasItemEquipped @ 1151          | 0000  | –      | 0x407F | –      | All  |
| hasitemequipedreal       |       191 | HasItemEquippedReal @ 1176      | 0000  | –      | 0x40C2 | –      | All  |
| hasitemequipped          |       192 | HasItemEquipped @ 1151          | 0000  | –      | –      | –      | –    |
| hasitemequippedreal      |       193 | HasItemEquippedReal @ 1176      | 0000  | –      | –      | –      | –    |
| hasiteminslot            |       194 | HasItemSlot @ 1106              | 0000  | –      | –      | –      | –    |
| hasitemslot              |       195 | HasItemSlot @ 1106              | 0000  | –      | 0x40B2 | –      | All  |
| hasitemtype              |       196 | HasItem @ 1045                  | 0000  | –      | –      | –      | –    |
| hasitemtypeslot          |       197 | HasItemTypeSlot @ 1124          | 0000  | –      | –      | –      | –    |
| hasweaponequiped         |       198 | HasWeaponEquipped @ 3692        | 0000  | 0x4064 | 0x4064 | 0x4064 | All  |
| hasweaponequipped        |       199 | HasWeaponEquipped @ 3692        | 0000  | –      | –      | –      | –    |
| haveanyspells            |       200 | HaveAnySpells @ 1293            | 0000  | 0x4032 | 0x4032 | 0x4032 | All  |
| haveknownspell           |       201 | KnowSpell @ 1328                | 0000  | –      | –      | –      | EE   |
| haveknownspellres        |       202 | KnowSpell @ 1328                | 0000  | –      | –      | –      | –    |
| havespell                |       203 | HaveSpell @ 1274                | 0000  | 0x4031 | 0x4031 | 0x4031 | All  |
| havespellparty           |       204 | HaveSpellParty @ 1303           | 0000  | –      | 0x40DA | –      | EE   |
| havespellres             |       205 | HaveSpell @ 1274                | 0000  | –      | 0x4031 | –      | –    |
| haveusableweapon         |       206 | OutOfAmmo @ 3654                | 0000  | –      | –      | –      | –    |
| haveusableweaponequipped |       207 | HaveUsableWeaponEquipped @ 3676 | 0000  | –      | –      | –      | –    |
| heard                    |       208 | Heard @ 3415                    | 0000  | –      | –      | –      | All  |
| help                     |       209 | Help_Trigger @ 3499             | 0000  | 0x0003 | 0x0003 | 0x0003 | All  |
| helpex                   |       210 | HelpEX @ 3440                   | 0000  | –      | –      | 0x40A8 | –    |
| hitby                    |       211 | HitBy @ 3410                    | 0000  | 0x0020 | 0x0020 | 0x0020 | All  |
| hotkey                   |       212 | HotKey @ 3287                   | 0000  | 0x0021 | 0x0021 | 0x0021 | All  |
| hp                       |       213 | HP @ 1928                       | 0000  | 0x4010 | 0x4010 | 0x4010 | All  |
| hpgt                     |       214 | HPGT @ 1943                     | 0000  | 0x4011 | 0x4011 | 0x4011 | All  |
| hplost                   |       215 | HPLost @ 2017                   | 0000  | –      | –      | –      | –    |
| hplostgt                 |       216 | HPLostGT @ 2032                 | 0000  | –      | –      | –      | –    |
| hplostlt                 |       217 | HPLostLT @ 2047                 | 0000  | –      | –      | –      | –    |
| hplt                     |       218 | HPLT @ 1958                     | 0000  | 0x4012 | 0x4012 | 0x4012 | All  |
| hppercent                |       219 | HPPercent @ 2062                | 0000  | 0x402C | 0x402C | 0x402C | All  |
| hppercentgt              |       220 | HPPercentGT @ 2075              | 0000  | 0x402E | 0x402E | 0x402E | All  |
| hppercentlt              |       221 | HPPercentLT @ 2088              | 0000  | 0x402D | 0x402D | 0x402D | All  |

## I

| Name                          | Link line | Handler @ line                       | Flags | BG1    | BG2    | IWD    | Base |
| ----------------------------- | --------: | ------------------------------------ | ----- | ------ | ------ | ------ | ---- |
| ifvalidforpartydialog         |       222 | IsValidForPartyDialog @ 269          | 0000  | –      | 0x40A8 | –      | EE   |
| ifvalidforpartydialogue       |       223 | IsValidForPartyDialog @ 269          | 0000  | –      | 0x40A8 | –      | –    |
| immunetospelllevel            |       224 | ImmuneToSpellLevel @ 4467            | 0000  | –      | –      | –      | EE   |
| inactivearea                  |       225 | InActiveArea @ 2909                  | 0000  | –      | 0x40A0 | –      | All  |
| incutscenemode                |       226 | InCutSceneMode @ 3066                | 0000  | –      | –      | –      | –    |
| ini                           |       227 | INI @ 4765                           | 0000  | –      | –      | –      | EE   |
| inline                        |       228 | InLine @ 1583                        | 0000  | –      | 0x4092 | –      | All  |
| inmyarea                      |       229 | InMyArea @ 2921                      | 0000  | –      | 0x40CB | –      | All  |
| inmygroup                     |       230 | InMyGroup @ 4088                     | 0000  | –      | 0x40B4 | –      | All  |
| inparty                       |       231 | InParty @ 326                        | 0000  | 0x4043 | 0x4043 | 0x4043 | All  |
| inpartyallowdead              |       232 | InPartyAllowDead @ 331               | 0000  | –      | 0x40D3 | –      | All  |
| inpartyslot                   |       233 | InPartySlot @ 336                    | 0000  | –      | 0x4090 | –      | All  |
| internal                      |       234 | Internal @ 3145                      | 0000  | –      | –      | 0x40A0 | –    |
| internalgt                    |       235 | InternalGT @ 3160                    | 0000  | –      | –      | 0x40A1 | –    |
| internallt                    |       236 | InternalLT @ 3175                    | 0000  | –      | –      | 0x40A2 | –    |
| interactingwith               |       237 | InteractingWith @ 3312               | 0000  | 0x4062 | 0x4062 | 0x4062 | All  |
| intrap                        |       238 | InTrap @ 408                         | 0000  | –      | –      | –      | –    |
| inventoryfull                 |       239 | InventoryFull @ 1246                 | 0000  | –      | 0x40C1 | –      | All  |
| inview                        |       240 | LOS @ 2393                           | 0000  | –      | –      | –      | –    |
| inwatcherskeep                |       241 | AreaStartsWith @ 2862                | 0000  | –      | 0x40DB | –      | –    |
| inweaponrange                 |       242 | InWeaponRange @ 3625                 | 0000  | 0x4063 | 0x4063 | 0x4063 | All  |
| isaclown                      |       243 | IsAClown @ 353                       | 0000  | –      | –      | –      | –    |
| isactive                      |       244 | IsActive @ 377                       | 0000  | –      | 0x40BD | –      | All  |
| isanimationid                 |       245 | AnimationID @ 3236                   | 0000  | –      | –      | –      | –    |
| iscreatureareaflag            |       246 | IsCreatureAreaFlag @ 3766            | 0000  | –      | –      | –      | –    |
| iscreaturehiddeninshadows     |       247 | IsCreatureHiddenInShadows @ 3931     | 0000  | –      | –      | –      | –    |
| isfacingobject                |       248 | IsFacingObject @ 3378                | 0000  | –      | –      | –      | –    |
| isfacingsavedrotation         |       249 | IsFacingSavedRotation @ 3364         | 0000  | –      | –      | –      | –    |
| isforcedrandomencounteractive |       250 | IsForcedRandomEncounterActive @ 4834 | 0000  | –      | –      | –      | EE   |
| isgabber                      |       251 | IsGabber @ 362                       | 0000  | –      | 0x40BC | –      | All  |
| isheartoffurymodeon           |       252 | NightmareModeOn @ 3545               | 0000  | –      | –      | –      | –    |
| isinguardianmantle            |       253 | IsInGuardianMantle @ 4143            | 0000  | –      | –      | –      | –    |
| islocked                      |       254 | IsLocked @ 2663                      | 0000  | –      | –      | –      | –    |
| isextendednight               |       255 | IsExtendedNight @ 2943               | 0000  | –      | –      | –      | –    |
| ismarkedspell                 |       256 | IsMarkedSpell @ 2362                 | 0000  | –      | –      | –      | –    |
| isoverme                      |       257 | IsOverMe @ 1779                      | 0000  | 0x407D | 0x407D | 0x407D | All  |
| ispathcriticalobject          |       258 | IsPathCriticalObject @ 3780          | 0000  | –      | –      | –      | –    |
| isplayernumber                |       259 | IsPlayerNumber @ 3726                | 0000  | –      | –      | –      | –    |
| isrotation                    |       260 | IsRotation @ 3348                    | 0000  | –      | –      | –      | –    |
| isscriptname                  |       261 | CalledByName @ 3210                  | 0000  | –      | –      | –      | –    |
| isspelltargetvalid            |       262 | IsSpellTargetValid @ 2305            | 0000  | –      | –      | –      | –    |
| isteambiton                   |       263 | IsTeamBitOn @ 242                    | 0000  | –      | –      | –      | –    |
| istouchgui                    |       264 | IsTouchGUI @ 4312                    | 0000  | –      | –      | –      | EE   |
| isvalidforpartydialog         |       265 | IsValidForPartyDialog @ 269          | 0000  | –      | 0x40A8 | –      | D    |
| isvalidforpartydialogue       |       266 | IsValidForPartyDialog @ 269          | 0000  | –      | 0x40A8 | –      | –    |
| isweaponranged                |       267 | IsWeaponRanged @ 4022                | 0000  | –      | –      | 0x40A4 | EE   |
| isweather                     |       268 | IsWeather @ 3945                     | 0000  | –      | –      | –      | –    |
| itemisidentified              |       269 | ItemIsIdentified @ 1084              | 0000  | –      | –      | –      | –    |

## J

| Name  | Link line | Handler @ line | Flags | BG1    | BG2    | IWD    | Base |
| ----- | --------: | -------------- | ----- | ------ | ------ | ------ | ---- |
| joins |       270 | Joins @ 3515   | 0000  | 0x0004 | 0x0004 | 0x0004 | All  |

## K

| Name      | Link line | Handler @ line   | Flags | BG1    | BG2    | IWD    | Base |
| --------- | --------: | ---------------- | ----- | ------ | ------ | ------ | ---- |
| killed    |       271 | Killed @ 1893    | 0000  | 0x004B | 0x004B | 0x004B | All  |
| kit       |       272 | Kit @ 453        | 0000  | –      | 0x40BB | –      | All  |
| knowspell |       273 | KnowSpell @ 1328 | 0000  | –      | –      | –      | –    |

## L

| Name               | Link line | Handler @ line                  | Flags | BG1    | BG2    | IWD    | Base |
| ------------------ | --------: | ------------------------------- | ----- | ------ | ------ | ------ | ---- |
| lastmarkedobject   |       274 | LastMarkedObject_Trigger @ 3425 | 0000  | –      | –      | –      | –    |
| lastpersontalkedto |       275 | LastPersonTalkedTo @ 3331       | 0000  | –      | –      | –      | –    |
| leaves             |       276 | Leaves @ 3520                   | 0000  | 0x0005 | 0x0005 | 0x0005 | All  |
| level              |       277 | Level @ 2680                    | 0000  | –      | 0x4094 | –      | All  |
| levelgt            |       278 | LevelGT @ 2723                  | 0000  | –      | 0x4095 | –      | All  |
| levelinclass       |       279 | LevelInClass @ 2712             | 0000  | –      | –      | –      | –    |
| levelinclassgt     |       280 | LevelInClassGT @ 2745           | 0000  | –      | –      | –      | –    |
| levelinclasslt     |       281 | LevelInClassLT @ 2778           | 0000  | –      | –      | –      | –    |
| levellt            |       282 | LevelLT @ 2756                  | 0000  | –      | 0x4096 | –      | All  |
| levelparty         |       283 | LevelParty @ 3012               | 0000  | –      | 0x40D7 | –      | EE   |
| levelpartygt       |       284 | LevelPartyGT @ 3032             | 0000  | –      | 0x40D8 | –      | EE   |
| levelpartylt       |       285 | LevelPartyLT @ 3022             | 0000  | –      | 0x40D9 | –      | EE   |
| localsequal        |       286 | LocalsEqual @ 758               | 0000  | –      | 0x409B | –      | All  |
| localsgt           |       287 | LocalsGT @ 765                  | 0000  | –      | 0x409C | –      | All  |
| localslt           |       288 | LocalsLT @ 772                  | 0000  | –      | 0x409D | –      | All  |
| los                |       289 | LOS @ 2393                      | 0000  | 0x4013 | 0x4013 | 0x4013 | All  |
| lt                 |       290 | LT @ 4667                       | 0000  | –      | –      | –      | –    |

## M

| Name             | Link line | Handler @ line        | Flags | BG1    | BG2    | IWD    | Base |
| ---------------- | --------: | --------------------- | ----- | ------ | ------ | ------ | ---- |
| modalstate       |       291 | ModalState @ 3910     | 0000  | –      | 0x40C9 | 0x40B1 | All  |
| modalstateobject |       292 | ModalState @ 3910     | 0000  | –      | –      | –      | EE   |
| morale           |       293 | Morale @ 2502         | 0000  | 0x4014 | 0x4014 | 0x4014 | All  |
| moralegt         |       294 | MoraleGT @ 2517       | 0000  | 0x4015 | 0x4015 | 0x4015 | All  |
| moralelt         |       295 | MoraleLT @ 2532       | 0000  | 0x4016 | 0x4016 | 0x4016 | All  |
| movementrate     |       296 | MovementRate @ 4341   | 0000  | –      | –      | –      | –    |
| movementrategt   |       297 | MovementRateGT @ 4356 | 0000  | –      | –      | –      | –    |
| movementratelt   |       298 | MovementRateLT @ 4371 | 0000  | –      | –      | –      | –    |

## N

| Name                       | Link line | Handler @ line                    | Flags | BG1    | BG2    | IWD    | Base |
| -------------------------- | --------: | --------------------------------- | ----- | ------ | ------ | ------ | ---- |
| name                       |       299 | CalledByName @ 3210               | 0000  | –      | 0x40A5 | –      | All  |
| namelessbitthedust         |       300 | NamelessBitTheDust @ 1888         | 0000  | –      | –      | –      | –    |
| nearbydialog               |       301 | NearbyDialog @ 259                | 0000  | –      | –      | –      | –    |
| nearbydialogue             |       302 | NearbyDialog @ 259                | 0000  | –      | –      | –      | –    |
| nearlocation               |       303 | NearLocation @ 1635               | 0000  | –      | –      | 0x40A9 | EE   |
| nearsavedlocation          |       304 | NearSavedLocation @ 1661          | 0000  | –      | –      | 0x4099 | EE   |
| nexttriggerobject          |       305 | –                                 | 0000  | –      | –      | –      | –    |
| nightmaremodeon            |       306 | NightmareModeOn @ 3545            | 0000  | –      | –      | 0x40AE | EE   |
| notstatecheck              |       307 | NotStateCheck @ 2596              | 0000  | 0x4038 | 0x4038 | 0x4038 | All  |
| nulldialog                 |       308 | NullDialog @ 3191                 | 0000  | –      | –      | –      | –    |
| nulldialogue               |       309 | NullDialog @ 3191                 | 0000  | –      | –      | –      | –    |
| numberoftimestalkedto      |       310 | NumTimesTalkedTo @ 1349           | 0000  | 0x4039 | 0x4039 | 0x4039 | EE   |
| numbouncingspelllevel      |       311 | NumBouncingSpellLevel @ 4443      | 0000  | –      | –      | –      | –    |
| numbouncingspelllevelgt    |       312 | NumBouncingSpellLevelGT @ 4449    | 0000  | –      | –      | –      | –    |
| numbouncingspelllevellt    |       313 | NumBouncingSpellLevelLT @ 4455    | 0000  | –      | –      | –      | –    |
| numcreature                |       314 | NumCreatures @ 2406               | 0000  | 0x4028 | 0x4028 | 0x4028 | All  |
| numcreaturegt              |       315 | NumCreaturesGT @ 2457             | 0000  | 0x402A | 0x402A | 0x402A | All  |
| numcreaturelt              |       316 | NumCreaturesLT @ 2433             | 0000  | 0x4029 | 0x4029 | 0x4029 | All  |
| numcreaturesatmylevel      |       317 | NumCreaturesAtMyLevel @ 2416      | 0000  | –      | –      | –      | –    |
| numcreaturesgtmylevel      |       318 | NumCreaturesGTMyLevel @ 2464      | 0000  | –      | –      | –      | –    |
| numcreaturesltmylevel      |       319 | NumCreaturesLTMyLevel @ 2440      | 0000  | –      | –      | –      | –    |
| numcreaturevsparty         |       320 | NumCreatureVsParty @ 2481         | 0000  | –      | 0x4080 | –      | All  |
| numcreaturevspartygt       |       321 | NumCreatureVsPartyGT @ 2488       | 0000  | –      | 0x4082 | –      | All  |
| numcreaturevspartylt       |       322 | NumCreatureVsPartyLT @ 2495       | 0000  | –      | 0x4081 | –      | All  |
| numdead                    |       323 | NumDead @ 624                     | 0000  | 0x4071 | 0x4071 | 0x4071 | All  |
| numdeadgt                  |       324 | NumDeadGT @ 638                   | 0000  | 0x4072 | 0x4072 | 0x4072 | All  |
| numdeadlt                  |       325 | NumDeadLT @ 652                   | 0000  | 0x4073 | 0x4073 | 0x4073 | All  |
| numimmunetospelllevel      |       326 | NumImmuneToSpellLevel @ 4483      | 0000  | –      | –      | –      | –    |
| numimmunetospelllevelgt    |       327 | NumImmuneToSpellLevelGT @ 4489    | 0000  | –      | –      | –      | –    |
| numimmunetospelllevellt    |       328 | NumImmuneToSpellLevelLT @ 4495    | 0000  | –      | –      | –      | –    |
| numinparty                 |       329 | PartyCountEQ @ 2982               | 0000  | 0x406A | 0x406A | 0x406A | All  |
| numinpartyalive            |       330 | PartyCountAliveEQ @ 2997          | 0000  | –      | 0x40B8 | –      | All  |
| numinpartyalivegt          |       331 | PartyCountAliveGT @ 3007          | 0000  | –      | 0x40B9 | –      | All  |
| numinpartyalivelt          |       332 | PartyCountAliveLT @ 3002          | 0000  | –      | 0x40BA | –      | All  |
| numinpartygt               |       333 | PartyCountGT @ 2992               | 0000  | 0x406B | 0x406B | 0x406B | All  |
| numinpartylt               |       334 | PartyCountLT @ 2987               | 0000  | 0x406C | 0x406C | 0x406C | All  |
| numitems                   |       335 | NumItems @ 953                    | 0000  | 0x4077 | 0x4077 | 0x4077 | All  |
| numitemsgt                 |       336 | NumItemsGT @ 959                  | 0000  | 0x4078 | 0x4078 | 0x4078 | All  |
| numitemslt                 |       337 | NumItemsLT @ 965                  | 0000  | 0x4079 | 0x4079 | 0x4079 | All  |
| numitemsparty              |       338 | NumItemsParty @ 890               | 0000  | 0x407A | 0x407A | 0x407A | All  |
| numitemspartygt            |       339 | NumItemsPartyGT @ 903             | 0000  | 0x407B | 0x407B | 0x407B | All  |
| numitemspartylt            |       340 | NumItemsPartyLT @ 916             | 0000  | 0x407C | 0x407C | 0x407C | All  |
| numkilledbyparty           |       341 | NumKilledByParty @ 4781           | 0000  | –      | –      | –      | EE   |
| numkilledbypartygt         |       342 | NumKilledByPartyGT @ 4789         | 0000  | –      | –      | –      | EE   |
| numkilledbypartylt         |       343 | NumKilledByPartyLT @ 4797         | 0000  | –      | –      | –      | EE   |
| nummirrorimages            |       344 | NumMirrorImages @ 4387            | 0000  | –      | –      | –      | –    |
| nummirrorimagesgt          |       345 | NumMirrorImagesGT @ 4398          | 0000  | –      | –      | –      | –    |
| nummirrorimageslt          |       346 | NumMirrorImagesLT @ 4409          | 0000  | –      | –      | –      | –    |
| numtimesinteracted         |       347 | NumTimesInteracted @ 1391         | 0000  | 0x4059 | 0x4059 | 0x4059 | All  |
| numtimesinteractedgt       |       348 | NumTimesInteractedGT @ 1408       | 0000  | 0x405A | 0x405A | 0x405A | All  |
| numtimesinteractedlt       |       349 | NumTimesInteractedLT @ 1425       | 0000  | 0x405B | 0x405B | 0x405B | All  |
| numtimesinteractedobject   |       350 | NumTimesInteractedObject @ 1446   | 0000  | –      | –      | –      | –    |
| numtimesinteractedobjectgt |       351 | NumTimesInteractedObjectGT @ 1462 | 0000  | –      | –      | –      | –    |
| numtimesinteractedobjectlt |       352 | NumTimesInteractedObjectLT @ 1478 | 0000  | –      | –      | –      | –    |
| numtimestalkedto           |       353 | NumTimesTalkedTo @ 1349           | 0000  | 0x4039 | 0x4039 | 0x4039 | D    |
| numtimestalkedtogt         |       354 | NumTimesTalkedToGT @ 1363         | 0000  | 0x403A | 0x403A | 0x403A | All  |
| numtimestalkedtolt         |       355 | NumTimesTalkedToLT @ 1377         | 0000  | 0x403B | 0x403B | 0x403B | All  |
| numtrappingspelllevel      |       356 | NumTrappingSpellLevel @ 4531      | 0000  | –      | –      | –      | –    |
| numtrappingspelllevelgt    |       357 | NumTrappingSpellLevelGT @ 4548    | 0000  | –      | –      | –      | –    |
| numtrappingspelllevellt    |       358 | NumTrappingSpellLevelLT @ 4565    | 0000  | –      | –      | –      | –    |

## O

| Name                  | Link line | Handler @ line               | Flags | BG1    | BG2    | IWD    | Base |
| --------------------- | --------: | ---------------------------- | ----- | ------ | ------ | ------ | ---- |
| objectactionlistempty |       359 | ObjectActionListEmpty @ 1493 | 0000  | –      | 0x409E | –      | All  |
| objitemcounteq        |       360 | NumItems @ 953               | 0000  | –      | –      | –      | –    |
| objitemcountgt        |       361 | NumItemsGT @ 959             | 0000  | –      | –      | –      | –    |
| objitemcountlt        |       362 | NumItemsLT @ 965             | 0000  | –      | –      | –      | –    |
| oncreation            |       363 | OnCreation @ 854             | 0000  | 0x0036 | 0x0036 | 0x0036 | All  |
| onisland              |       364 | OnIsland @ 423               | 0000  | –      | –      | 0x40B0 | –    |
| onscreen              |       365 | OnScreen @ 3717              | 0000  | –      | 0x409F | –      | All  |
| opened                |       366 | Opened @ 1741                | 0000  | 0x0052 | 0x0052 | 0x0052 | All  |
| openfailed            |       367 | OpenFailed @ 1730            | 0000  | –      | –      | –      | –    |
| openstate             |       368 | OpenState @ 2635             | 0000  | 0x4076 | 0x4076 | 0x4076 | All  |
| or                    |       369 | Or @ 1689                    | 0000  | –      | 0x4089 | 0x4089 | All  |
| originalclass         |       370 | OriginalClass @ 4585         | 0000  | –      | –      | –      | EE   |
| outofammo             |       371 | OutOfAmmo @ 3654             | 0000  | 0x4058 | 0x4058 | 0x4058 | All  |
| ownsfloatermessage    |       372 | OwnsFloaterMessage @ 3057    | 0000  | –      | –      | –      | –    |

## P

| Name                   | Link line | Handler @ line                | Flags | BG1    | BG2    | IWD    | Base |
| ---------------------- | --------: | ----------------------------- | ----- | ------ | ------ | ------ | ---- |
| partycounteq           |       373 | PartyCountEQ @ 2982           | 0000  | –      | –      | –      | –    |
| partycountgt           |       374 | PartyCountGT @ 2992           | 0000  | –      | –      | –      | –    |
| partycountlt           |       375 | PartyCountLT @ 2987           | 0000  | –      | –      | –      | –    |
| partygold              |       376 | PartyGold @ 3042              | 0000  | 0x404E | 0x404E | 0x404E | All  |
| partygoldgt            |       377 | PartyGoldGT @ 3047            | 0000  | 0x404F | 0x404F | 0x404F | All  |
| partygoldlt            |       378 | PartyGoldLT @ 3052            | 0000  | 0x4050 | 0x4050 | 0x4050 | All  |
| partyhasitem           |       379 | PartyHasItem @ 1217           | 0000  | 0x4042 | 0x4042 | 0x4042 | All  |
| partyhasitemidentified |       380 | PartyHasItemIdentified @ 1232 | 0000  | –      | 0x40A9 | –      | All  |
| partyitemcounteq       |       381 | NumItemsParty @ 890           | 0000  | –      | –      | –      | –    |
| partyitemcountgt       |       382 | NumItemsPartyGT @ 903         | 0000  | –      | –      | –      | –    |
| partyitemcountlt       |       383 | NumItemsPartyLT @ 916         | 0000  | –      | –      | –      | –    |
| partylevelvs           |       384 | NumCreatureVsParty @ 2481     | 0000  | –      | –      | 0x40B8 | –    |
| partylevelvsgt         |       385 | NumCreatureVsPartyGT @ 2488   | 0000  | –      | –      | 0x40B9 | –    |
| partylevelvslt         |       386 | NumCreatureVsPartyLT @ 2495   | 0000  | –      | –      | 0x40C0 | –    |
| partymemberdied        |       387 | PartyMemberDied @ 1883        | 0000  | –      | 0x0088 | –      | All  |
| partyrested            |       388 | PartyRested @ 4017            | 0000  | –      | 0x0093 | –      | All  |
| pccanseepoint          |       389 | PCCanSeePoint @ 3742          | 0000  | –      | –      | –      | –    |
| pcinstore              |       390 | PCInStore @ 3706              | 0000  | –      | –      | –      | –    |
| personalspacedistance  |       391 | PersonalSpaceDistance @ 1522  | 0000  | –      | 0x40B3 | –      | All  |
| picklockfailed         |       392 | PickLockFailed @ 1725         | 0000  | 0x0060 | 0x0060 | 0x0060 | All  |
| pickpocketfailed       |       393 | PickpocketFailed @ 1720       | 0000  | 0x005D | 0x005D | 0x005D | All  |
| proficiency            |       394 | Proficiency @ 3074            | 0000  | –      | –      | –      | EE   |
| proficiencygt          |       395 | ProficiencyGT @ 3086          | 0000  | –      | –      | –      | EE   |
| proficiencylt          |       396 | ProficiencyLT @ 3098          | 0000  | –      | –      | –      | EE   |

## R

| Name                      | Link line | Handler @ line                  | Flags | BG1    | BG2    | IWD    | Base |
| ------------------------- | --------: | ------------------------------- | ----- | ------ | ------ | ------ | ---- |
| race                      |       397 | Race @ 1898                     | 0000  | 0x4017 | 0x4017 | 0x4017 | All  |
| randomnum                 |       398 | RandomNum @ 2611                | 0000  | 0x4047 | 0x4047 | 0x4047 | All  |
| randomnumgt               |       399 | RandomNumGT @ 2619              | 0000  | 0x4048 | 0x4048 | 0x4048 | All  |
| randomnumlt               |       400 | RandomNumLT @ 2627              | 0000  | 0x4049 | 0x4049 | 0x4049 | All  |
| randomstatcheck           |       401 | RandomStatCheck @ 3987          | 0000  | –      | –      | –      | –    |
| range                     |       402 | Range @ 1535                    | 0000  | 0x4018 | 0x4018 | 0x4018 | All  |
| reaction                  |       403 | Reaction @ 40                   | 0000  | 0x403C | 0x403C | 0x403C | All  |
| reactiongt                |       404 | ReactionGT @ 57                 | 0000  | 0x403D | 0x403D | 0x403D | All  |
| reactionlt                |       405 | ReactionLT @ 74                 | 0000  | 0x403E | 0x403E | 0x403E | All  |
| realglobaltimerexact      |       406 | RealGlobalTimerExact @ 779      | 0000  | –      | 0x40B5 | –      | All  |
| realglobaltimerexpired    |       407 | RealGlobalTimerExpired @ 791    | 0000  | –      | 0x40B6 | –      | All  |
| realglobaltimernotexpired |       408 | RealGlobalTimerNotExpired @ 800 | 0000  | –      | 0x40B7 | –      | All  |
| receivedorder             |       409 | ReceivedOrder @ 3510            | 0000  | 0x0006 | 0x0006 | 0x0006 | All  |
| reputation                |       410 | Reputation @ 111                | 0000  | 0x4019 | 0x4019 | 0x4019 | All  |
| reputationgt              |       411 | ReputationGT @ 121              | 0000  | 0x401A | 0x401A | 0x401A | All  |
| reputationlt              |       412 | ReputationLT @ 131              | 0000  | 0x401B | 0x401B | 0x401B | All  |
| reserved                  |       413 | –                               | 0000  | –      | –      | –      | –    |
| reserved1                 |       414 | –                               | 0000  | –      | –      | –      | –    |
| reserved2                 |       415 | –                               | 0000  | –      | –      | –      | –    |
| reserved3                 |       416 | –                               | 0000  | –      | –      | –      | –    |
| reset                     |       417 | Reset @ 4898                    | 0000  | 0x0055 | 0x0055 | 0x0055 | All  |

## S

| Name                | Link line | Handler @ line                | Flags | BG1    | BG2    | IWD    | Base |
| ------------------- | --------: | ----------------------------- | ----- | ------ | ------ | ------ | ---- |
| said                |       418 | False @ 1516                  | 0000  | 0x0007 | 0x0007 | 0x0007 | All  |
| school              |       419 | School @ 436                  | 0000  | –      | –      | 0x40A3 | –    |
| secretdoordetected  |       420 | SecretDoorDetected @ 4840     | 0000  | –      | –      | –      | EE   |
| see                 |       421 | See @ 2377                    | 0000  | 0x401C | 0x401C | 0x401C | All  |
| sequence            |       422 | Sequence @ 4037               | 0000  | –      | –      | 0x40AF | –    |
| setlastmarkedobject |       423 | SetLastMarkedObject @ 2269    | 0000  | –      | –      | –      | –    |
| setmarkedspell      |       424 | SetMarkedSpell_Trigger @ 2343 | 0000  | –      | –      | –      | –    |
| setspelltarget      |       425 | SetSpellTarget @ 2286         | 0000  | –      | –      | –      | –    |
| specifics           |       426 | Specifics @ 489               | 0000  | 0x401D | 0x401D | 0x401D | All  |
| spellcast           |       427 | SpellCast @ 4216              | 0000  | –      | 0x0091 | –      | All  |
| spellcastinnate     |       428 | SpellCastInnate @ 4226        | 0000  | –      | 0x00A7 | –      | All  |
| spellcastonme       |       429 | SpellCastOnMe @ 4231          | 0000  | –      | 0x00A1 | –      | All  |
| spellcastpriest     |       430 | SpellCastPriest @ 4221        | 0000  | –      | 0x00A6 | –      | All  |
| statecheck          |       431 | StateCheck @ 2566             | 0000  | 0x4037 | 0x4037 | 0x4037 | All  |
| stealfailed         |       432 | StealFailed @ 1715            | 0000  | 0x005E | 0x005E | 0x005E | All  |
| storehasitem        |       433 | StoreHasItem @ 1036           | 0000  | –      | –      | –      | –    |
| storymodeon         |       434 | StoryModeOn @ 3562            | 0000  | –      | –      | –      | EE   |
| stuffglobalrandom   |       435 | StuffGlobalRandom @ 3753      | 0000  | –      | –      | –      | –    |
| subrace             |       436 | SubRace @ 220                 | 0000  | –      | –      | –      | –    |
| summoned            |       437 | Summoned @ 4888               | 0000  | –      | 0x0097 | –      | All  |
| summoninglimit      |       438 | SummoningLimit @ 859          | 0000  | –      | –      | 0x40B2 | –    |
| summoninglimitgt    |       439 | SummoningLimitGT @ 869        | 0000  | –      | –      | 0x40B3 | –    |
| summoninglimitlt    |       440 | SummoningLimitLT @ 879        | 0000  | –      | –      | 0x40B4 | –    |
| switch              |       441 | Switch @ 4881                 | 0000  | –      | –      | –      | EE   |
| systemvariable      |       442 | SystemVariable_Trigger @ 4191 | 0000  | –      | –      | –      | –    |

## T

| Name                  | Link line | Handler @ line               | Flags | BG1    | BG2    | IWD    | Base |
| --------------------- | --------: | ---------------------------- | ----- | ------ | ------ | ------ | ---- |
| targetunreachable     |       443 | TargetUnreachable @ 2977     | 0000  | 0x0026 | 0x0026 | 0x0026 | All  |
| team                  |       444 | Team @ 209                   | 0000  | –      | –      | –      | –    |
| time                  |       445 | Time @ 3262                  | 0000  | 0x401E | 0x401E | 0x401E | All  |
| timegt                |       446 | TimeGT @ 3272                | 0000  | 0x4068 | 0x4068 | 0x4068 | All  |
| timelt                |       447 | TimeLT @ 3280                | 0000  | 0x4069 | 0x4069 | 0x4069 | All  |
| timeofday             |       448 | TimeOfDay @ 3965             | 0000  | 0x401F | 0x401F | 0x401F | All  |
| timeractive           |       449 | TimerActive @ 4072           | 0000  | –      | –      | 0x4097 | –    |
| timerexpired          |       450 | TimerExpired @ 4064          | 0000  | 0x0022 | 0x0022 | 0x0022 | All  |
| timestopcounter       |       451 | TimeStopCounter @ 4502       | 0000  | –      | –      | –      | –    |
| timestopcountergt     |       452 | TimeStopCounterGT @ 4507     | 0000  | –      | –      | –      | –    |
| timestopcounterlt     |       453 | TimeStopCounterLT @ 4512     | 0000  | –      | –      | –      | –    |
| timestopobject        |       454 | TimeStopObject @ 4518        | 0000  | –      | –      | –      | –    |
| tookdamage            |       455 | TookDamage @ 3405            | 0000  | –      | 0x00CC | –      | All  |
| totalitemcnt          |       456 | TotalItemCnt @ 929           | 0000  | –      | –      | 0x40B5 | –    |
| totalitemcntexclude   |       457 | TotalItemCntExclude @ 941    | 0000  | –      | –      | 0x40C1 | –    |
| totalitemcntexcludegt |       458 | TotalItemCntExcludeGT @ 983  | 0000  | –      | –      | 0x40C2 | –    |
| totalitemcntexcludelt |       459 | TotalItemCntExcludeLT @ 1007 | 0000  | –      | –      | 0x40C3 | –    |
| totalitemcntgt        |       460 | TotalItemCntGT @ 971         | 0000  | –      | –      | 0x40B6 | –    |
| totalitemcntlt        |       461 | TotalItemCntLT @ 995         | 0000  | –      | –      | 0x40B7 | –    |
| traptriggered         |       462 | TrapTriggered @ 3307         | 0000  | –      | 0x0087 | –      | All  |
| trigger               |       463 | TriggerTrigger @ 1694        | 0000  | 0x0024 | 0x0024 | 0x0024 | All  |
| triggerclick          |       464 | Clicked @ 1704               | 0000  | –      | –      | –      | –    |
| triggersetglobal      |       465 | TriggerSetGlobal @ 608       | 0000  | –      | –      | –      | –    |
| true                  |       466 | True @ 1341                  | 0000  | 0x4023 | 0x4023 | 0x4023 | All  |
| turnedby              |       467 | TurnedBy @ 4267              | 0000  | 0x0008 | 0x0008 | 0x0008 | All  |

## U

| Name                   | Link line | Handler @ line                | Flags | BG1    | BG2    | IWD    | Base |
| ---------------------- | --------: | ----------------------------- | ----- | ------ | ------ | ------ | ---- |
| unlocked               |       468 | Unlocked @ 1764               | 0000  | 0x0057 | 0x0057 | 0x0057 | All  |
| unselectablevariable   |       469 | UnselectableVariable @ 2789   | 0000  | 0x406D | 0x406D | 0x406D | All  |
| unselectablevariablegt |       470 | UnselectableVariableGT @ 2798 | 0000  | 0x406E | 0x406E | 0x406E | All  |
| unselectablevariablelt |       471 | UnselectableVariableLT @ 2807 | 0000  | 0x406F | 0x406F | 0x406F | All  |
| unusable               |       472 | Unusable @ 4120               | 0000  | 0x0009 | 0x0009 | 0x0009 | All  |
| usedexit               |       473 | UsedExit @ 4276               | 0000  | –      | –      | –      | –    |

## V

| Name   | Link line | Handler @ line | Flags | BG1 | BG2 | IWD | Base |
| ------ | --------: | -------------- | ----- | --- | --- | --- | ---- |
| vacant |       474 | Vacant @ 3606  | 0000  | –   | –   | –   | –    |

## W

| Name              | Link line | Handler @ line           | Flags | BG1 | BG2    | IWD | Base |
| ----------------- | --------: | ------------------------ | ----- | --- | ------ | --- | ---- |
| walkedtotrigger   |       475 | WalkedToTrigger @ 1699   | 0000  | –   | 0x00D6 | –   | EE   |
| wasindialog       |       476 | WasInDialog @ 849        | 0000  | –   | –      | –   | –    |
| weaponcandamage   |       477 | WeaponCanDamage @ 4754   | 0000  | –   | –      | –   | EE   |
| weaponeffectivevs |       478 | WeaponEffectiveVs @ 4740 | 0000  | –   | –      | –   | EE   |

## X

| Name | Link line | Handler @ line | Flags | BG1 | BG2    | IWD | Base |
| ---- | --------: | -------------- | ----- | --- | ------ | --- | ---- |
| xor  |       479 | Xor @ 615      | 0008  | –   | –      | –   | –    |
| xp   |       480 | XP @ 2101      | 0000  | –   | 0x40C3 | –   | All  |
| xpgt |       481 | XPGT @ 2115    | 0000  | –   | 0x40C4 | –   | All  |
| xplt |       482 | XPLT @ 2129    | 0000  | –   | 0x40C5 | –   | All  |
