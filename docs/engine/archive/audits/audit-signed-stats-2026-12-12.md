# Signed skill and Records values · 2026-12-12

GUIScript.cpp:201–221,6122–6136 converts values above 0x80000000 to signed
integers for GetPlayerStat. The Actor stores unsigned values. The port already
has the binding, but the skill picker and Records read the raw storage.

On the BG2 demo, BG2:EE, BG:EE and IWD:EE, applying PickPocketsModifier
of −5 to a thief with zero ranks showed 4294967291 in GUIREC window 3.
The budget became −4294965511 and the plus button spent nothing.
LUSkillsSelection.py:279–296,392–423 reads the signed base and modified
values, caps the budget against remaining capacity and removes display
modifiers before saving the allocated points.

After two levels of drain (FXOpcodes.cpp:6199–6236), Records displayed
six skills in the billions. GUIRECCommon.py:486–500 suppresses negative
skills. The same issue showed −20% fire resistance as 4294967276%,
−3 missile AC as +4294967293 and a −2 saving throw as 4294967294.
Use the binding for these quantities, including the base used for deltas
(GUIRECCommon.py:610–649, GUIREC.py:447–464,561–621, GUICommon.py:772–776,
LevelUp.py:86–91,185–199,373–388,431–433). Preserve raw actor storage.
