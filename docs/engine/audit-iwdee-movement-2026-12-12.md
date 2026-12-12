# IWD:EE movement rates (IWE-8)

The earlier table comparison counted only a subset of names. The mounted
BG2:EE MOVerate table has 64 rows and the classic IWD table has 396. Neither
represents the EE animation set.

Before changing the code I grouped 1,062 standalone CRE resources from the
local IWD:EE key by their 216 animation IDs. For one creature per ID I loaded
the actor with the iwdee profile, called SetAnimationID and compared its base
movement rate with the matching four-digit animation INI's general.move_scale.
All 216 supplied an integer. The mounted table or walk frame fallback
(Actor.cpp:409–426) disagreed for 203 IDs representing 1,000 CRE resources.
Classic IWD covered 115 IDs and disagreed on 25 of those.

| Example | ID   | Before | EE move_scale | Classic IWD |
| ------- | ---- | -----: | ------------: | ----------: |
| ACCALIA | 6010 |     10 |             9 |           9 |
| AS1BEAR | 7200 |      9 |             4 |           4 |
| AS1WOLF | 7b00 |     10 |             8 |          15 |
| AD2ZOMB | ee00 |     24 |             4 |     missing |
| CHAIRM1 | 4100 |     44 |             0 |           0 |

Actor.cpp:399–429 notes EE animation INIs but GemRB has no iwdee profile.
Use the installed animation rate for this profile when the stock inherited
table is active. Preserve custom tables, explicit zero, the normal fallback
for missing or invalid values, and CalculateSpeedFromRate (Actor.cpp:5343–5358).
Do not ship game data.

## After r2306

The same probe found zero mismatches across 216 IDs, both on creature
load and after applying the animation again. The regression test checks
four loaded actors, including a stationary one, and their computed walk
intervals. The profile accepts integer rates from 0 to 255. Modified
movement tables keep the existing table and frame rules.
