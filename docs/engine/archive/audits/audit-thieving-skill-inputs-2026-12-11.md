# Thieving skill input review · 2026-12-11

| ID    | Port location                                                | Oracle                                                                                         | Finding                                                                                                                                                                                                                                                                |
| ----- | ------------------------------------------------------------ | ---------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| THS-1 | `core/Scriptable/Highlightable.js` TryPickLock and TryDisarm | `Highlightable.cpp:182–193,274–293`, `Actor.cpp:2505–2522`                                     | Both checks read the stored skill as a signed int. A negative modified lockpicking or disarming stat can instead be treated as a very high skill in the port.                                                                                                          |
| THS-2 | `plugins/FXOpcodes/handlers.js` FindTraps                    | `FXOpcodes.cpp:4844–4864,4880–4903,4918–4929`, `Door.cpp:283–296`, `Highlightable.cpp:215–233` | The opcode delivers detection skill to signed door and trap methods, while the illusion test uses unsigned skill and roll. The port passes wrapped negatives into detection as positive values and can read a signed Search result incorrectly in the illusion branch. |
| THS-3 | `core/GameScript/ActionLinks.js` PickPockets                 | `Actions.cpp:4701–4726`                                                                        | Classic pickpocket skill and target skill are signed ints. The IWD2 opposing XP level is also signed in this check. Raw unsigned values can reverse success and failure.                                                                                               |

Verified clean: classic lockpicking succeeds on a tie, while trap
disarming requires strictly more than the DC. Pickpocketing retains
the native IWD2 comparison and the classic target stat value of 255
as a separate branch (`Highlightable.cpp:182–204,292–317`,
`Actions.cpp:4701–4726`).
