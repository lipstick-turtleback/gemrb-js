# Audit: projectiles drawn with their black background (2026-12-24)

The owner saw it in the release picture `fight-3`: a Noble Efreeti's Agannazar's Scorcher is a string of black patches
with fire in the middle of each.

**Method.** Every projectile that the tables of BG2:EE name was read (250 records), with the first 80 frames of its
flying picture. A picture made to be added to the scene is light on black, so nearly all solid pixels along its outline are
black. Such pictures were compared with the blending the record asks for (travel flags 0x80 and 0x200).

**Finding.** Of the pictures whose outline is black, the game's own records ask for blending wherever the picture is
light. Five records do not, and all five are GemRB's stand-ins for projectiles that the original drew from its executable
(`unhardcoded/bg2ee/*.pro`, numbers from `gemprjtl.ids`):

| Record     | Picture    | Black outline | Flags | The same picture, or its sibling, elsewhere |
| ---------- | ---------- | ------------- | ----- | ------------------------------------------- |
| `SPSCORCH` | `SPSCORCH` | 100%          | 0     | `SCORCHER.PRO` of the game: 0x280           |
| `SPFIREWL` | `SPSCORCH` | 100%          | 0     | the same                                    |
| `SPSCORIC` | `SPSCORIC` | 100%          | 0     | the ice twin of `SPSCORCH`                  |
| `SPFDEATH` | `SPFDEATH` | 100%          | 0     | —                                           |
| `HLYMITE`  | `HLYMITE`  | 100%          | 0     | GemRB's own `SPHOLYMT`: 0x80                |

LINEBLEND-1 repaired the spell for the player, whose version uses the game's `SCORCHER.PRO`. Monsters' versions use number
108, the stand-in.

**Left as they are.** `ICGHIT` (its flags are 0 in the game's own file) and the black sparkles (`TRAVELB`), which are meant
to be black.

## The flash of a hit

The owner asked why the flames inside a fireball have black borders (release picture `spell-fireball`).

**Finding.** They are the flash that every victim of fire shows. GemRB takes it from its own `damage.2da`: picture
`SPFIRIMP`, color gradient 19 put into palette places 4 to 15. In this picture those places hold the hottest yellows, so the
middle of the flame turned grey with black edges. Cold used the same flame with an icy gradient. After it came up to three
small flames `SPBURN` on the very same spot, which added up to a white blob.

**What the game says.** The Enhanced Edition has a table for it, `dmgtypes.2da` (IESDP): `FIREH` for fire and `COLDH` for
cold, both with their own colors and blending, and nothing lingering. GemRB does not read it.

**Outcome.** Fixed as DMGTYPES-1. The game's table decides where there is one; the classic games keep GemRB's.
