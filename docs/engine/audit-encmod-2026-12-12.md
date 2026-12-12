# Kit carrying capacity, 2026-12-12

Actor.cpp:10368–10379 loads the optional encmod table through GameData,
applies the kit percentage with integer truncation, then adds Strong Back.
The port requested services.loadTable, which the actor service bag lacks.
The existing r1367 test supplied that missing method and masked the defect.

Before the fix a loaded IWD:EE actor with capacity 120 ignored a synthetic
50 percent GameData modifier. The result stayed 120 instead of 180 and the
table received zero queries. The local stock install has no encmod table.
This affects installs that supply one. Both InventoryCommon and the movement
load bands (Actor.cpp:5313–5331) consume the incorrect maximum.

After r2307 the loaded actor made one query and returned 180. The regression
test also checks a negative modifier, the missing kit default, integer rounding
before Strong Back and full, reduced and zero movement.
