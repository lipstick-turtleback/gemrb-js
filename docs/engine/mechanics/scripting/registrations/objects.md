# Object filter registrations

[Oracle registration check](../../../../tests/scripting/registrations/objects.test.js) · [Base-column check](../../../../tests/scripting/registrations/objects.installed.test.js) · [Specification](../../index.md) · [Linking algorithm](../registrations.md) · [Object filter execution](../object-selectors.md)

Find the script spelling in the first column. The next two columns locate the registration in `GameScript.cpp`'s `objectnames[]` (`core/GameScript/GameScript.cpp:1123–1264`) and the handler definition in `Objects.cpp`. Numbers following @ are source lines. Both registries on this page are two-field `{ name, function }` entries: `ObjectLink` and `IDSLink` carry no static flag word — unlike the three-field `ActionLink` and `TriggerLink` — so neither table has a Flags column, and neither has a null row (139 filter entries and 14 identifier entries, all bound). Use these source lines to find the implementation. File opcodes come from IDS.

Classic columns give IESDP numeric matches by name for BG1 TotS, BG2 ToB and IWD TotL. A dash means no exact match in the sampled source. [The oracle check](../../../../tests/scripting/registrations/objects.test.js) re-derives every classic cell from the IESDP object listings, so a stale number or a renamed entry fails instead of lingering. Base lists installations where this specific registration wins at least one linked slot before GemRB overrides. **All** includes the BG2 demo and all three EEs. **EE** covers all three EEs. D = demo, B = BG:EE, S = BG2:EE and I = IWD:EE. A dash there can reflect a different alias or an unbound name. The B, S and I limbs are derived from each installation's own `OBJECT.IDS` by walking its pair list backwards (`SetupObjects`, `GameScript.cpp:1503–1533`): the last spelling of a number claims the slot and an earlier spelling of the same number collides. In the shipped EE tables the only duplicated numbers are the `eigth*`/`eighth*` pairs, whose spellings share a handler, so the installed data alone cannot say which one won — [the base-column check](../../../../tests/scripting/registrations/objects.installed.test.js) pins the letters and the walk direction separately. The demo limb has no unpacked `OBJECT.IDS` here. See [coverage and limitations](../registrations.md#coverage-and-limitations).

[B](#b) · [E](#e) · [F](#f) · [G](#g) · [L](#l) · [M](#m) · [N](#n) · [P](#p) · [S](#s) · [T](#t) · [W](#w)

## B

| Name   | Link line | Handler @ line | BG1 | BG2 | IWD | Base |
| ------ | --------: | -------------- | --- | --- | --- | ---- |
| bestac |      1124 | BestAC @ 703   | –   | 48  | –   | All  |

## E

| Name                       | Link line | Handler @ line                 | BG1 | BG2 | IWD | Base |
| -------------------------- | --------: | ------------------------------ | --- | --- | --- | ---- |
| eighthfarthestenemyof      |      1125 | EighthFarthestEnemyOf @ 840    | –   | –   | –   | BS   |
| eighthnearest              |      1126 | EighthNearest @ 1076           | 44  | 44  | 44  | All  |
| eighthnearestallyof        |      1127 | EighthNearestAllyOf @ 1129     | –   | –   | –   | BS   |
| eighthnearestdoor          |      1128 | EighthNearestDoor @ 79         | –   | 83  | –   | EE   |
| eighthnearestenemyof       |      1129 | EighthNearestEnemyOf @ 890     | –   | –   | –   | All  |
| eighthnearestenemyoftype   |      1130 | EighthNearestEnemyOfType @ 945 | –   | –   | –   | BS   |
| eighthnearestmygroupoftype |      1131 | EighthNearestEnemyOfType @ 945 | –   | –   | –   | BS   |
| eigthnearestenemyof        |      1132 | EighthNearestEnemyOf @ 890     | 35  | 35  | 35  | –    |
| eigthnearestenemyoftype    |      1133 | EighthNearestEnemyOfType @ 945 | –   | 57  | –   | DI   |
| eigthnearestmygroupoftype  |      1134 | EighthNearestEnemyOfType @ 945 | –   | 67  | –   | DI   |

## F

| Name                       | Link line | Handler @ line                 | BG1 | BG2 | IWD | Base |
| -------------------------- | --------: | ------------------------------ | --- | --- | --- | ---- |
| familiar                   |      1135 | Familiar @ 1161                | –   | –   | –   | EE   |
| familiarsummoner           |      1136 | FamiliarSummoner @ 1178        | –   | –   | –   | EE   |
| farthest                   |      1137 | Farthest @ 795                 | –   | –   | –   | –    |
| farthestenemyof            |      1138 | FarthestEnemyOf @ 805          | –   | –   | –   | BS   |
| fifthfarthestenemyof       |      1139 | FifthFarthestEnemyOf @ 825     | –   | –   | –   | BS   |
| fifthnearest               |      1140 | FifthNearest @ 1061            | 41  | 41  | 41  | All  |
| fifthnearestallyof         |      1141 | FifthNearestAllyOf @ 1114      | –   | –   | –   | BS   |
| fifthnearestdoor           |      1142 | FifthNearestDoor @ 64          | –   | 80  | –   | EE   |
| fifthnearestenemyof        |      1143 | FifthNearestEnemyOf @ 875      | 32  | 32  | 32  | All  |
| fifthnearestenemyoftype    |      1144 | FifthNearestEnemyOfType @ 930  | –   | 54  | –   | All  |
| fifthnearestmygroupoftype  |      1145 | FifthNearestEnemyOfType @ 930  | –   | 64  | –   | All  |
| fourthfarthestenemyof      |      1146 | FourthFarthestEnemyOf @ 820    | –   | –   | –   | BS   |
| fourthnearest              |      1147 | FourthNearest @ 1056           | 40  | 40  | 40  | All  |
| fourthnearestallyof        |      1148 | FourthNearestAllyOf @ 1109     | –   | –   | –   | BS   |
| fourthnearestdoor          |      1149 | FourthNearestDoor @ 59         | –   | 79  | –   | EE   |
| fourthnearestenemyof       |      1150 | FourthNearestEnemyOf @ 870     | 31  | 31  | 31  | All  |
| fourthnearestenemyoftype   |      1151 | FourthNearestEnemyOfType @ 925 | –   | 53  | –   | All  |
| fourthnearestmygroupoftype |      1152 | FourthNearestEnemyOfType @ 925 | –   | 63  | –   | All  |

## G

| Name    | Link line | Handler @ line | BG1 | BG2 | IWD | Base |
| ------- | --------: | -------------- | --- | --- | --- | ---- |
| gabber  |      1153 | Gabber @ 146   | –   | –   | –   | –    |
| groupof |      1154 | GroupOf @ 265  | 3   | 3   | 3   | All  |

## L

| Name             | Link line | Handler @ line         | BG1 | BG2 | IWD | Base |
| ---------------- | --------: | ---------------------- | --- | --- | --- | ---- |
| lastattackerof   |      1155 | LastAttackerOf @ 376   | 10  | 10  | 10  | All  |
| lastcommandedby  |      1156 | LastCommandedBy @ 320  | 13  | 13  | 13  | All  |
| lastheardby      |      1157 | LastHeardBy @ 247      | 20  | 20  | 20  | All  |
| lasthelp         |      1158 | LastHelp @ 231         | 16  | 16  | 16  | All  |
| lasthitter       |      1159 | LastHitter @ 392       | 15  | 15  | 15  | All  |
| lastkilled       |      1160 | LastKilled @ 336       | –   | –   | –   | BS   |
| lastmarkedobject |      1161 | LastMarkedObject @ 170 | –   | –   | –   | –    |
| lastseenby       |      1162 | LastSeenBy @ 204       | 18  | 18  | 18  | All  |
| lastsummonerof   |      1163 | LastSummonerOf @ 440   | –   | 49  | –   | All  |
| lasttalkedtoby   |      1164 | LastTalkedToBy @ 424   | 19  | 19  | 19  | All  |
| lasttargetedby   |      1165 | LastTargetedBy @ 370   | 11  | 11  | 11  | All  |
| lasttrigger      |      1166 | LastTrigger @ 156      | 17  | 17  | 17  | All  |
| leaderof         |      1167 | LeaderOf @ 408         | 2   | 2   | 2   | All  |
| leastdamagedof   |      1168 | LeastDamagedOf @ 773   | 7   | 7   | 7   | All  |

## M

| Name          | Link line | Handler @ line         | BG1 | BG2 | IWD | Base |
| ------------- | --------: | ---------------------- | --- | --- | --- | ---- |
| marked        |      1169 | LastMarkedObject @ 170 | –   | –   | –   | –    |
| mostdamagedof |      1170 | MostDamagedOf @ 749    | 6   | 6   | 6   | All  |
| myself        |      1171 | Myself @ 27            | 1   | 1   | 1   | All  |
| mytarget      |      1172 | MyTarget @ 354         | –   | –   | –   | –    |

## N

| Name                      | Link line | Handler @ line                   | BG1 | BG2 | IWD | Base |
| ------------------------- | --------: | -------------------------------- | --- | --- | --- | ---- |
| nearest                   |      1173 | Nearest @ 1041                   | 14  | 14  | 14  | All  |
| nearestallyof             |      1174 | NearestAllyOf @ 1094             | –   | –   | –   | BS   |
| nearestdoor               |      1175 | NearestDoor @ 44                 | –   | 76  | –   | EE   |
| nearestenemyof            |      1176 | NearestEnemyOf @ 855             | 12  | 12  | 12  | All  |
| nearestenemyoftype        |      1177 | NearestEnemyOfType @ 910         | –   | 50  | –   | All  |
| nearestenemysummoned      |      1178 | NearestEnemySummoned @ 905       | –   | –   | –   | –    |
| nearestmygroupoftype      |      1179 | NearestMyGroupOfType @ 960       | –   | 60  | –   | All  |
| nearestpc                 |      1180 | NearestPC @ 1011                 | –   | –   | –   | –    |
| ninthfarthestenemyof      |      1181 | NinthFarthestEnemyOf @ 845       | –   | –   | –   | BS   |
| ninthnearest              |      1182 | NinthNearest @ 1081              | 45  | 45  | 45  | All  |
| ninthnearestallyof        |      1183 | NinthNearestAllyOf @ 1134        | –   | –   | –   | BS   |
| ninthnearestdoor          |      1184 | NinthNearestDoor @ 84            | –   | 84  | –   | EE   |
| ninthnearestenemyof       |      1185 | NinthNearestEnemyOf @ 895        | 36  | 36  | 36  | All  |
| ninthnearestenemyoftype   |      1186 | NinthNearestEnemyOfType @ 950    | –   | 58  | –   | All  |
| ninthnearestmygroupoftype |      1187 | NinthNearestMyGroupOfType @ 1000 | –   | 68  | –   | All  |
| nothing                   |      1188 | Nothing @ 1194                   | 0   | 0   | 0   | All  |

## P

| Name         | Link line | Handler @ line     | BG1 | BG2 | IWD | Base |
| ------------ | --------: | ------------------ | --- | --- | --- | ---- |
| partyslot1   |      1189 | PartySlot1 @ 582   | –   | –   | –   | EE   |
| partyslot2   |      1190 | PartySlot2 @ 587   | –   | –   | –   | EE   |
| partyslot3   |      1191 | PartySlot3 @ 592   | –   | –   | –   | EE   |
| partyslot4   |      1192 | PartySlot4 @ 597   | –   | –   | –   | EE   |
| partyslot5   |      1193 | PartySlot5 @ 602   | –   | –   | –   | EE   |
| partyslot6   |      1194 | PartySlot6 @ 607   | –   | –   | –   | EE   |
| partyslot7   |      1195 | PartySlot7 @ 612   | –   | –   | –   | –    |
| partyslot8   |      1196 | PartySlot8 @ 617   | –   | –   | –   | –    |
| partyslot9   |      1197 | PartySlot9 @ 622   | –   | –   | –   | –    |
| partyslot10  |      1198 | PartySlot10 @ 627  | –   | –   | –   | –    |
| player1      |      1199 | Player1 @ 482      | 21  | 21  | 21  | All  |
| player1fill  |      1200 | Player1Fill @ 487  | –   | 70  | –   | EE   |
| player2      |      1201 | Player2 @ 492      | 22  | 22  | 22  | All  |
| player2fill  |      1202 | Player2Fill @ 497  | –   | 71  | –   | EE   |
| player3      |      1203 | Player3 @ 502      | 23  | 23  | 23  | All  |
| player3fill  |      1204 | Player3Fill @ 507  | –   | 72  | –   | EE   |
| player4      |      1205 | Player4 @ 512      | 24  | 24  | 24  | All  |
| player4fill  |      1206 | Player4Fill @ 517  | –   | 73  | –   | EE   |
| player5      |      1207 | Player5 @ 522      | 25  | 25  | 25  | All  |
| player5fill  |      1208 | Player5Fill @ 527  | –   | 74  | –   | EE   |
| player6      |      1209 | Player6 @ 532      | 26  | 26  | 26  | All  |
| player6fill  |      1210 | Player6Fill @ 537  | –   | 75  | –   | EE   |
| player7      |      1211 | Player7 @ 542      | –   | –   | –   | –    |
| player7fill  |      1212 | Player7Fill @ 547  | –   | –   | –   | –    |
| player8      |      1213 | Player8 @ 552      | –   | –   | –   | –    |
| player8fill  |      1214 | Player8Fill @ 557  | –   | –   | –   | –    |
| player9      |      1215 | Player9 @ 562      | –   | –   | –   | –    |
| player9fill  |      1216 | Player9Fill @ 567  | –   | –   | –   | –    |
| player10     |      1217 | Player10 @ 572     | –   | –   | –   | –    |
| player10fill |      1218 | Player10Fill @ 577 | –   | –   | –   | –    |
| protectedby  |      1219 | ProtectedBy @ 304  | 8   | 8   | 8   | All  |
| protectorof  |      1220 | ProtectorOf @ 287  | 9   | 9   | 9   | All  |
| protagonist  |      1221 | Protagonist @ 99   | 27  | 27  | 27  | All  |

## S

| Name                        | Link line | Handler @ line                    | BG1 | BG2 | IWD | Base |
| --------------------------- | --------: | --------------------------------- | --- | --- | --- | ---- |
| secondfarthestenemyof       |      1222 | SecondFarthestEnemyOf @ 810       | –   | –   | –   | BS   |
| secondnearest               |      1223 | SecondNearest @ 1046              | 38  | 38  | 38  | All  |
| secondnearestallyof         |      1224 | SecondNearestAllyOf @ 1099        | –   | –   | –   | BS   |
| secondnearestdoor           |      1225 | SecondNearestDoor @ 49            | –   | 77  | –   | EE   |
| secondnearestenemyof        |      1226 | SecondNearestEnemyOf @ 860        | 29  | 29  | 29  | All  |
| secondnearestenemyoftype    |      1227 | SecondNearestEnemyOfType @ 915    | –   | 51  | –   | All  |
| secondnearestmygroupoftype  |      1228 | SecondNearestMyGroupOfType @ 965  | –   | 61  | –   | All  |
| selectedcharacter           |      1229 | SelectedCharacter @ 1144          | –   | –   | –   | –    |
| seventhfarthestenemyof      |      1230 | SeventhFarthestEnemyOf @ 835      | –   | –   | –   | BS   |
| seventhnearest              |      1231 | SeventhNearest @ 1071             | 43  | 43  | 43  | All  |
| seventhnearestallyof        |      1232 | SeventhNearestAllyOf @ 1124       | –   | –   | –   | BS   |
| seventhnearestdoor          |      1233 | SeventhNearestDoor @ 74           | –   | 82  | –   | EE   |
| seventhnearestenemyof       |      1234 | SeventhNearestEnemyOf @ 885       | 34  | 34  | 34  | All  |
| seventhnearestenemyoftype   |      1235 | SeventhNearestEnemyOfType @ 940   | –   | 56  | –   | All  |
| seventhnearestmygroupoftype |      1236 | SeventhNearestMyGroupOfType @ 990 | –   | 66  | –   | All  |
| sixthfarthestenemyof        |      1237 | SixthFarthestEnemyOf @ 830        | –   | –   | –   | BS   |
| sixthnearest                |      1238 | SixthNearest @ 1066               | 42  | 42  | 42  | All  |
| sixthnearestallyof          |      1239 | SixthNearestAllyOf @ 1119         | –   | –   | –   | BS   |
| sixthnearestdoor            |      1240 | SixthNearestDoor @ 69             | –   | 81  | –   | EE   |
| sixthnearestenemyof         |      1241 | SixthNearestEnemyOf @ 880         | 33  | 33  | 33  | All  |
| sixthnearestenemyoftype     |      1242 | SixthNearestEnemyOfType @ 935     | –   | 55  | –   | All  |
| sixthnearestmygroupoftype   |      1243 | SixthNearestMyGroupOfType @ 985   | –   | 65  | –   | All  |
| spelltarget                 |      1244 | SpellTarget @ 187                 | –   | –   | –   | –    |
| strongestof                 |      1245 | StrongestOf @ 657                 | 5   | 5   | 5   | All  |
| strongestofmale             |      1246 | StrongestOfMale @ 633             | 28  | 28  | 28  | All  |

## T

| Name                      | Link line | Handler @ line                   | BG1 | BG2 | IWD | Base |
| ------------------------- | --------: | -------------------------------- | --- | --- | --- | ---- |
| tenthfarthestenemyof      |      1247 | TenthFarthestEnemyOf @ 850       | –   | –   | –   | BS   |
| tenthnearest              |      1248 | TenthNearest @ 1086              | 46  | 46  | 46  | All  |
| tenthnearestallyof        |      1249 | TenthNearestAllyOf @ 1139        | –   | –   | –   | BS   |
| tenthnearestdoor          |      1250 | TenthNearestDoor @ 89            | –   | 85  | –   | EE   |
| tenthnearestenemyof       |      1251 | TenthNearestEnemyOf @ 900        | 37  | 37  | 37  | All  |
| tenthnearestenemyoftype   |      1252 | TenthNearestEnemyOfType @ 955    | –   | 59  | –   | All  |
| tenthnearestmygroupoftype |      1253 | TenthNearestMyGroupOfType @ 1005 | –   | 69  | –   | All  |
| thirdfarthestenemyof      |      1254 | ThirdFarthestEnemyOf @ 815       | –   | –   | –   | BS   |
| thirdnearest              |      1255 | ThirdNearest @ 1051              | 39  | 39  | 39  | All  |
| thirdnearestallyof        |      1256 | ThirdNearestAllyOf @ 1104        | –   | –   | –   | BS   |
| thirdnearestdoor          |      1257 | ThirdNearestDoor @ 54            | –   | 78  | –   | EE   |
| thirdnearestenemyof       |      1258 | ThirdNearestEnemyOf @ 865        | 30  | 30  | 30  | All  |
| thirdnearestenemyoftype   |      1259 | ThirdNearestEnemyOfType @ 920    | –   | 52  | –   | All  |
| thirdnearestmygroupoftype |      1260 | ThirdNearestMyGroupOfType @ 970  | –   | 62  | –   | All  |

## W

| Name      | Link line | Handler @ line  | BG1 | BG2 | IWD | Base |
| --------- | --------: | --------------- | --- | --- | --- | ---- |
| weakestof |      1261 | WeakestOf @ 680 | 4   | 4   | 4   | All  |
| worstac   |      1262 | WorstAC @ 726   | –   | 47  | –   | All  |

## Identifier fields

These use exact names from script layout tables. They are predicates on identifier fields, outside the numbered OBJECT.IDS filter namespace, and they live in their own registry, `idsnames[]` (`GameScript.cpp:1266–1282`), not in `objectnames[]`. Definitions are in `Objects.cpp`. The lookup rule differs from the filter table's: a filter spelling is matched as the start of the registration name (`FindLink`, `:1285–1298`), while an identifier name must match in full (`FindIdentifier`, `:1300–1311`). See [the linking algorithm](../registrations.md#building-the-tables).

| Identifier | Link line | Handler @ line       |
| ---------- | --------: | -------------------- |
| align      |      1267 | ID_Alignment @ 1204  |
| alignmen   |      1268 | ID_Alignment @ 1204  |
| alignmnt   |      1269 | ID_Alignment @ 1204  |
| avclass    |      1270 | ID_AVClass @ 1341    |
| class      |      1271 | ID_Class @ 1315      |
| classmsk   |      1272 | ID_ClassMask @ 1326  |
| ea         |      1273 | ID_Allegiance @ 1218 |
| faction    |      1274 | ID_Faction @ 1358    |
| gender     |      1275 | ID_Gender @ 1370     |
| general    |      1276 | ID_General @ 1376    |
| race       |      1277 | ID_Race @ 1346       |
| specific   |      1278 | ID_Specific @ 1382   |
| subrace    |      1279 | ID_Subrace @ 1352    |
| team       |      1280 | ID_Team @ 1364       |
