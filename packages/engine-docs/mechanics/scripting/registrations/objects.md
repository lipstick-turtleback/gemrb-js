# Object filter registrations

[Oracle registration check](../../../test/scripting/registrations/objects.test.js) · [Base-column check](../../../test/scripting/registrations/objects.installed.test.js) · [Specification](../../index.md) · [Linking algorithm](../registrations.md) · [Object filter execution](../object-selectors.md)

Find the script spelling in the first column. The next two columns locate the registration in `GameScript.cpp`'s `objectnames[]` (`core/GameScript/GameScript.cpp:1127–1268`) and the handler definition in `Objects.cpp`. Numbers following @ are source lines. Both registries on this page are two-field `{ name, function }` entries: `ObjectLink` and `IDSLink` carry no static flag word — unlike the three-field `ActionLink` and `TriggerLink` — so neither table has a Flags column, and neither has a null row (139 filter entries and 14 identifier entries, all bound). Use these source lines to find the implementation. File opcodes come from IDS.

Classic columns give IESDP numeric matches by name for BG1 TotS, BG2 ToB and IWD TotL. A dash means no exact match in the sampled source. [The oracle check](../../../test/scripting/registrations/objects.test.js) re-derives every classic cell from the IESDP object listings, so a stale number or a renamed entry fails instead of lingering. Base lists installations where this specific registration wins at least one linked slot before GemRB overrides. **All** includes the BG2 demo and all three EEs. **EE** covers all three EEs. D = demo, B = BG:EE, S = BG2:EE and I = IWD:EE. A dash there can reflect a different alias or an unbound name. The B, S and I limbs are derived from each installation's own `OBJECT.IDS` by walking its pair list backwards (`SetupObjects`, `GameScript.cpp:1507–1537`): the last spelling of a number claims the slot and an earlier spelling of the same number collides. In the shipped EE tables the only duplicated numbers are the `eigth*`/`eighth*` pairs, whose spellings share a handler, so the installed data alone cannot say which one won — [the base-column check](../../../test/scripting/registrations/objects.installed.test.js) pins the letters and the walk direction separately. The demo limb has no unpacked `OBJECT.IDS` here. See [coverage and limitations](../registrations.md#coverage-and-limitations).

[B](#b) · [E](#e) · [F](#f) · [G](#g) · [L](#l) · [M](#m) · [N](#n) · [P](#p) · [S](#s) · [T](#t) · [W](#w)

## B

| Name   | Link line | Handler @ line | BG1 | BG2 | IWD | Base |
| ------ | --------: | -------------- | --- | --- | --- | ---- |
| bestac |      1128 | BestAC @ 703   | –   | 48  | –   | All  |

## E

| Name                       | Link line | Handler @ line                 | BG1 | BG2 | IWD | Base |
| -------------------------- | --------: | ------------------------------ | --- | --- | --- | ---- |
| eighthfarthestenemyof      |      1129 | EighthFarthestEnemyOf @ 840    | –   | –   | –   | BS   |
| eighthnearest              |      1130 | EighthNearest @ 1076           | 44  | 44  | 44  | All  |
| eighthnearestallyof        |      1131 | EighthNearestAllyOf @ 1129     | –   | –   | –   | BS   |
| eighthnearestdoor          |      1132 | EighthNearestDoor @ 79         | –   | 83  | –   | EE   |
| eighthnearestenemyof       |      1133 | EighthNearestEnemyOf @ 890     | –   | –   | –   | All  |
| eighthnearestenemyoftype   |      1134 | EighthNearestEnemyOfType @ 945 | –   | –   | –   | BS   |
| eighthnearestmygroupoftype |      1135 | EighthNearestEnemyOfType @ 945 | –   | –   | –   | BS   |
| eigthnearestenemyof        |      1136 | EighthNearestEnemyOf @ 890     | 35  | 35  | 35  | –    |
| eigthnearestenemyoftype    |      1137 | EighthNearestEnemyOfType @ 945 | –   | 57  | –   | DI   |
| eigthnearestmygroupoftype  |      1138 | EighthNearestEnemyOfType @ 945 | –   | 67  | –   | DI   |

## F

| Name                       | Link line | Handler @ line                 | BG1 | BG2 | IWD | Base |
| -------------------------- | --------: | ------------------------------ | --- | --- | --- | ---- |
| familiar                   |      1139 | Familiar @ 1161                | –   | –   | –   | EE   |
| familiarsummoner           |      1140 | FamiliarSummoner @ 1178        | –   | –   | –   | EE   |
| farthest                   |      1141 | Farthest @ 795                 | –   | –   | –   | –    |
| farthestenemyof            |      1142 | FarthestEnemyOf @ 805          | –   | –   | –   | BS   |
| fifthfarthestenemyof       |      1143 | FifthFarthestEnemyOf @ 825     | –   | –   | –   | BS   |
| fifthnearest               |      1144 | FifthNearest @ 1061            | 41  | 41  | 41  | All  |
| fifthnearestallyof         |      1145 | FifthNearestAllyOf @ 1114      | –   | –   | –   | BS   |
| fifthnearestdoor           |      1146 | FifthNearestDoor @ 64          | –   | 80  | –   | EE   |
| fifthnearestenemyof        |      1147 | FifthNearestEnemyOf @ 875      | 32  | 32  | 32  | All  |
| fifthnearestenemyoftype    |      1148 | FifthNearestEnemyOfType @ 930  | –   | 54  | –   | All  |
| fifthnearestmygroupoftype  |      1149 | FifthNearestEnemyOfType @ 930  | –   | 64  | –   | All  |
| fourthfarthestenemyof      |      1150 | FourthFarthestEnemyOf @ 820    | –   | –   | –   | BS   |
| fourthnearest              |      1151 | FourthNearest @ 1056           | 40  | 40  | 40  | All  |
| fourthnearestallyof        |      1152 | FourthNearestAllyOf @ 1109     | –   | –   | –   | BS   |
| fourthnearestdoor          |      1153 | FourthNearestDoor @ 59         | –   | 79  | –   | EE   |
| fourthnearestenemyof       |      1154 | FourthNearestEnemyOf @ 870     | 31  | 31  | 31  | All  |
| fourthnearestenemyoftype   |      1155 | FourthNearestEnemyOfType @ 925 | –   | 53  | –   | All  |
| fourthnearestmygroupoftype |      1156 | FourthNearestEnemyOfType @ 925 | –   | 63  | –   | All  |

## G

| Name    | Link line | Handler @ line | BG1 | BG2 | IWD | Base |
| ------- | --------: | -------------- | --- | --- | --- | ---- |
| gabber  |      1157 | Gabber @ 146   | –   | –   | –   | –    |
| groupof |      1158 | GroupOf @ 265  | 3   | 3   | 3   | All  |

## L

| Name             | Link line | Handler @ line         | BG1 | BG2 | IWD | Base |
| ---------------- | --------: | ---------------------- | --- | --- | --- | ---- |
| lastattackerof   |      1159 | LastAttackerOf @ 376   | 10  | 10  | 10  | All  |
| lastcommandedby  |      1160 | LastCommandedBy @ 320  | 13  | 13  | 13  | All  |
| lastheardby      |      1161 | LastHeardBy @ 247      | 20  | 20  | 20  | All  |
| lasthelp         |      1162 | LastHelp @ 231         | 16  | 16  | 16  | All  |
| lasthitter       |      1163 | LastHitter @ 392       | 15  | 15  | 15  | All  |
| lastkilled       |      1164 | LastKilled @ 336       | –   | –   | –   | BS   |
| lastmarkedobject |      1165 | LastMarkedObject @ 170 | –   | –   | –   | –    |
| lastseenby       |      1166 | LastSeenBy @ 204       | 18  | 18  | 18  | All  |
| lastsummonerof   |      1167 | LastSummonerOf @ 440   | –   | 49  | –   | All  |
| lasttalkedtoby   |      1168 | LastTalkedToBy @ 424   | 19  | 19  | 19  | All  |
| lasttargetedby   |      1169 | LastTargetedBy @ 370   | 11  | 11  | 11  | All  |
| lasttrigger      |      1170 | LastTrigger @ 156      | 17  | 17  | 17  | All  |
| leaderof         |      1171 | LeaderOf @ 408         | 2   | 2   | 2   | All  |
| leastdamagedof   |      1172 | LeastDamagedOf @ 773   | 7   | 7   | 7   | All  |

## M

| Name          | Link line | Handler @ line         | BG1 | BG2 | IWD | Base |
| ------------- | --------: | ---------------------- | --- | --- | --- | ---- |
| marked        |      1173 | LastMarkedObject @ 170 | –   | –   | –   | –    |
| mostdamagedof |      1174 | MostDamagedOf @ 749    | 6   | 6   | 6   | All  |
| myself        |      1175 | Myself @ 27            | 1   | 1   | 1   | All  |
| mytarget      |      1176 | MyTarget @ 354         | –   | –   | –   | –    |

## N

| Name                      | Link line | Handler @ line                   | BG1 | BG2 | IWD | Base |
| ------------------------- | --------: | -------------------------------- | --- | --- | --- | ---- |
| nearest                   |      1177 | Nearest @ 1041                   | 14  | 14  | 14  | All  |
| nearestallyof             |      1178 | NearestAllyOf @ 1094             | –   | –   | –   | BS   |
| nearestdoor               |      1179 | NearestDoor @ 44                 | –   | 76  | –   | EE   |
| nearestenemyof            |      1180 | NearestEnemyOf @ 855             | 12  | 12  | 12  | All  |
| nearestenemyoftype        |      1181 | NearestEnemyOfType @ 910         | –   | 50  | –   | All  |
| nearestenemysummoned      |      1182 | NearestEnemySummoned @ 905       | –   | –   | –   | –    |
| nearestmygroupoftype      |      1183 | NearestMyGroupOfType @ 960       | –   | 60  | –   | All  |
| nearestpc                 |      1184 | NearestPC @ 1011                 | –   | –   | –   | –    |
| ninthfarthestenemyof      |      1185 | NinthFarthestEnemyOf @ 845       | –   | –   | –   | BS   |
| ninthnearest              |      1186 | NinthNearest @ 1081              | 45  | 45  | 45  | All  |
| ninthnearestallyof        |      1187 | NinthNearestAllyOf @ 1134        | –   | –   | –   | BS   |
| ninthnearestdoor          |      1188 | NinthNearestDoor @ 84            | –   | 84  | –   | EE   |
| ninthnearestenemyof       |      1189 | NinthNearestEnemyOf @ 895        | 36  | 36  | 36  | All  |
| ninthnearestenemyoftype   |      1190 | NinthNearestEnemyOfType @ 950    | –   | 58  | –   | All  |
| ninthnearestmygroupoftype |      1191 | NinthNearestMyGroupOfType @ 1000 | –   | 68  | –   | All  |
| nothing                   |      1192 | Nothing @ 1194                   | 0   | 0   | 0   | All  |

## P

| Name         | Link line | Handler @ line     | BG1 | BG2 | IWD | Base |
| ------------ | --------: | ------------------ | --- | --- | --- | ---- |
| partyslot1   |      1193 | PartySlot1 @ 582   | –   | –   | –   | EE   |
| partyslot2   |      1194 | PartySlot2 @ 587   | –   | –   | –   | EE   |
| partyslot3   |      1195 | PartySlot3 @ 592   | –   | –   | –   | EE   |
| partyslot4   |      1196 | PartySlot4 @ 597   | –   | –   | –   | EE   |
| partyslot5   |      1197 | PartySlot5 @ 602   | –   | –   | –   | EE   |
| partyslot6   |      1198 | PartySlot6 @ 607   | –   | –   | –   | EE   |
| partyslot7   |      1199 | PartySlot7 @ 612   | –   | –   | –   | –    |
| partyslot8   |      1200 | PartySlot8 @ 617   | –   | –   | –   | –    |
| partyslot9   |      1201 | PartySlot9 @ 622   | –   | –   | –   | –    |
| partyslot10  |      1202 | PartySlot10 @ 627  | –   | –   | –   | –    |
| player1      |      1203 | Player1 @ 482      | 21  | 21  | 21  | All  |
| player1fill  |      1204 | Player1Fill @ 487  | –   | 70  | –   | EE   |
| player2      |      1205 | Player2 @ 492      | 22  | 22  | 22  | All  |
| player2fill  |      1206 | Player2Fill @ 497  | –   | 71  | –   | EE   |
| player3      |      1207 | Player3 @ 502      | 23  | 23  | 23  | All  |
| player3fill  |      1208 | Player3Fill @ 507  | –   | 72  | –   | EE   |
| player4      |      1209 | Player4 @ 512      | 24  | 24  | 24  | All  |
| player4fill  |      1210 | Player4Fill @ 517  | –   | 73  | –   | EE   |
| player5      |      1211 | Player5 @ 522      | 25  | 25  | 25  | All  |
| player5fill  |      1212 | Player5Fill @ 527  | –   | 74  | –   | EE   |
| player6      |      1213 | Player6 @ 532      | 26  | 26  | 26  | All  |
| player6fill  |      1214 | Player6Fill @ 537  | –   | 75  | –   | EE   |
| player7      |      1215 | Player7 @ 542      | –   | –   | –   | –    |
| player7fill  |      1216 | Player7Fill @ 547  | –   | –   | –   | –    |
| player8      |      1217 | Player8 @ 552      | –   | –   | –   | –    |
| player8fill  |      1218 | Player8Fill @ 557  | –   | –   | –   | –    |
| player9      |      1219 | Player9 @ 562      | –   | –   | –   | –    |
| player9fill  |      1220 | Player9Fill @ 567  | –   | –   | –   | –    |
| player10     |      1221 | Player10 @ 572     | –   | –   | –   | –    |
| player10fill |      1222 | Player10Fill @ 577 | –   | –   | –   | –    |
| protectedby  |      1223 | ProtectedBy @ 304  | 8   | 8   | 8   | All  |
| protectorof  |      1224 | ProtectorOf @ 287  | 9   | 9   | 9   | All  |
| protagonist  |      1225 | Protagonist @ 99   | 27  | 27  | 27  | All  |

## S

| Name                        | Link line | Handler @ line                    | BG1 | BG2 | IWD | Base |
| --------------------------- | --------: | --------------------------------- | --- | --- | --- | ---- |
| secondfarthestenemyof       |      1226 | SecondFarthestEnemyOf @ 810       | –   | –   | –   | BS   |
| secondnearest               |      1227 | SecondNearest @ 1046              | 38  | 38  | 38  | All  |
| secondnearestallyof         |      1228 | SecondNearestAllyOf @ 1099        | –   | –   | –   | BS   |
| secondnearestdoor           |      1229 | SecondNearestDoor @ 49            | –   | 77  | –   | EE   |
| secondnearestenemyof        |      1230 | SecondNearestEnemyOf @ 860        | 29  | 29  | 29  | All  |
| secondnearestenemyoftype    |      1231 | SecondNearestEnemyOfType @ 915    | –   | 51  | –   | All  |
| secondnearestmygroupoftype  |      1232 | SecondNearestMyGroupOfType @ 965  | –   | 61  | –   | All  |
| selectedcharacter           |      1233 | SelectedCharacter @ 1144          | –   | –   | –   | –    |
| seventhfarthestenemyof      |      1234 | SeventhFarthestEnemyOf @ 835      | –   | –   | –   | BS   |
| seventhnearest              |      1235 | SeventhNearest @ 1071             | 43  | 43  | 43  | All  |
| seventhnearestallyof        |      1236 | SeventhNearestAllyOf @ 1124       | –   | –   | –   | BS   |
| seventhnearestdoor          |      1237 | SeventhNearestDoor @ 74           | –   | 82  | –   | EE   |
| seventhnearestenemyof       |      1238 | SeventhNearestEnemyOf @ 885       | 34  | 34  | 34  | All  |
| seventhnearestenemyoftype   |      1239 | SeventhNearestEnemyOfType @ 940   | –   | 56  | –   | All  |
| seventhnearestmygroupoftype |      1240 | SeventhNearestMyGroupOfType @ 990 | –   | 66  | –   | All  |
| sixthfarthestenemyof        |      1241 | SixthFarthestEnemyOf @ 830        | –   | –   | –   | BS   |
| sixthnearest                |      1242 | SixthNearest @ 1066               | 42  | 42  | 42  | All  |
| sixthnearestallyof          |      1243 | SixthNearestAllyOf @ 1119         | –   | –   | –   | BS   |
| sixthnearestdoor            |      1244 | SixthNearestDoor @ 69             | –   | 81  | –   | EE   |
| sixthnearestenemyof         |      1245 | SixthNearestEnemyOf @ 880         | 33  | 33  | 33  | All  |
| sixthnearestenemyoftype     |      1246 | SixthNearestEnemyOfType @ 935     | –   | 55  | –   | All  |
| sixthnearestmygroupoftype   |      1247 | SixthNearestMyGroupOfType @ 985   | –   | 65  | –   | All  |
| spelltarget                 |      1248 | SpellTarget @ 187                 | –   | –   | –   | –    |
| strongestof                 |      1249 | StrongestOf @ 657                 | 5   | 5   | 5   | All  |
| strongestofmale             |      1250 | StrongestOfMale @ 633             | 28  | 28  | 28  | All  |

## T

| Name                      | Link line | Handler @ line                   | BG1 | BG2 | IWD | Base |
| ------------------------- | --------: | -------------------------------- | --- | --- | --- | ---- |
| tenthfarthestenemyof      |      1251 | TenthFarthestEnemyOf @ 850       | –   | –   | –   | BS   |
| tenthnearest              |      1252 | TenthNearest @ 1086              | 46  | 46  | 46  | All  |
| tenthnearestallyof        |      1253 | TenthNearestAllyOf @ 1139        | –   | –   | –   | BS   |
| tenthnearestdoor          |      1254 | TenthNearestDoor @ 89            | –   | 85  | –   | EE   |
| tenthnearestenemyof       |      1255 | TenthNearestEnemyOf @ 900        | 37  | 37  | 37  | All  |
| tenthnearestenemyoftype   |      1256 | TenthNearestEnemyOfType @ 955    | –   | 59  | –   | All  |
| tenthnearestmygroupoftype |      1257 | TenthNearestMyGroupOfType @ 1005 | –   | 69  | –   | All  |
| thirdfarthestenemyof      |      1258 | ThirdFarthestEnemyOf @ 815       | –   | –   | –   | BS   |
| thirdnearest              |      1259 | ThirdNearest @ 1051              | 39  | 39  | 39  | All  |
| thirdnearestallyof        |      1260 | ThirdNearestAllyOf @ 1104        | –   | –   | –   | BS   |
| thirdnearestdoor          |      1261 | ThirdNearestDoor @ 54            | –   | 78  | –   | EE   |
| thirdnearestenemyof       |      1262 | ThirdNearestEnemyOf @ 865        | 30  | 30  | 30  | All  |
| thirdnearestenemyoftype   |      1263 | ThirdNearestEnemyOfType @ 920    | –   | 52  | –   | All  |
| thirdnearestmygroupoftype |      1264 | ThirdNearestMyGroupOfType @ 970  | –   | 62  | –   | All  |

## W

| Name      | Link line | Handler @ line  | BG1 | BG2 | IWD | Base |
| --------- | --------: | --------------- | --- | --- | --- | ---- |
| weakestof |      1265 | WeakestOf @ 680 | 4   | 4   | 4   | All  |
| worstac   |      1266 | WorstAC @ 726   | –   | 47  | –   | All  |

## Identifier fields

These use exact names from script layout tables. They are predicates on identifier fields, outside the numbered OBJECT.IDS filter namespace, and they live in their own registry, `idsnames[]` (`GameScript.cpp:1270–1286`), not in `objectnames[]`. Definitions are in `Objects.cpp`. The lookup rule differs from the filter table's: a filter spelling is matched as the start of the registration name (`FindLink`, `:1285–1298`), while an identifier name must match in full (`FindIdentifier`, `:1300–1311`). See [the linking algorithm](../registrations.md#building-the-tables).

| Identifier | Link line | Handler @ line       |
| ---------- | --------: | -------------------- |
| align      |      1271 | ID_Alignment @ 1204  |
| alignmen   |      1272 | ID_Alignment @ 1204  |
| alignmnt   |      1273 | ID_Alignment @ 1204  |
| avclass    |      1274 | ID_AVClass @ 1341    |
| class      |      1275 | ID_Class @ 1315      |
| classmsk   |      1276 | ID_ClassMask @ 1326  |
| ea         |      1277 | ID_Allegiance @ 1218 |
| faction    |      1278 | ID_Faction @ 1358    |
| gender     |      1279 | ID_Gender @ 1370     |
| general    |      1280 | ID_General @ 1376    |
| race       |      1281 | ID_Race @ 1346       |
| specific   |      1282 | ID_Specific @ 1382   |
| subrace    |      1283 | ID_Subrace @ 1352    |
| team       |      1284 | ID_Team @ 1364       |
