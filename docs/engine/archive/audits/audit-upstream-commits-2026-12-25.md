# Audit: GemRB's commits since 0.9.5, and what we need from them (2026-12-25)

**Status, 2026-12-25:** the ten measured groups and the bug of our own beside walls are fixed. The rows and their tests are in
[fixed findings](../../found-issues-archive.md). The candidates that were only read are still open.

The owner asked for three things: fix the two bugs our notes attribute to GemRB, look at everything GemRB changed since its
last release, and find the fixes that this project needs. **Nothing in the port was changed in this round.**

**Method.** Upstream `master` at `6eeba9d25` (2026-12-25) has 961 commits since `v0.9.5` (2026-03-23), merges left out. Our
reference copy equals `cf82209b9` (2026-11-03) in code, so 764 of them were in what we ported from and 197 are new. All 197
were listed by title and files; the diffs of about 78 that can matter to BG2:EE were read, the others (other games, build
systems, documentation, SDL1, big-endian) were not. "Measured" below means that our own code was run; "read" means that the
two sources were compared and nothing was run.

## The two bugs in GemRB

- **Music at half speed (MUSICSPEED-1): fixed upstream** by `a3c17a3bb` (2026-12-02), with `9233ad370` and `5d469c864`. No
  release contains it yet.
- **Lightning Bolt passes through its target (BOLT-1): still there.** GemRB's core and plugins were compiled with clang and its
  own `lightb.pro` was thrown on an empty map of its demo game, without and with a patch:

| Case                                         | `master`    | Patched      |
| -------------------------------------------- | ----------- | ------------ |
| 384 throws from 48 sides, target missed      | 45          | 0            |
| 3000 random throws, target missed            | 437         | 0            |
| Bystanders whose circle the bolt crosses hit | 555 of 1241 | 1241 of 1241 |
| Bystanders clear of the bolt hit             | 0 of 1397   | 0 of 1394    |
| 600 throws at somebody beside a wall         | 319 missed  | 0 missed     |
| The same, struck twice                       | 16          | 0            |

The patch changes only `core/Projectile.cpp`: aim from the hand, look for creatures 128 pixels around the piece of path flown,
and strike each creature once per flight. It is not sent to GemRB. Not done: their CMake build, their test suite, a look at it
on screen, and a test for their suite.

## Fixes this project needs: measured

| Upstream                 | What is wrong here                                                                                                                                 | Evidence                                                                                            |
| ------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------- |
| `f58734dea`              | With "Heal Party on Rest" on (off by default), resting with a dead member never ends: the game hangs. `Rest.js` counts the dead among the injured. | 5 rests with all alive; stopped after 40 with one dead                                              |
| `ab58a6bd9`              | Fades and shakes run far too fast: `GlobalTimer.js` `update` returns without setting `startTime`.                                                  | In the game loop a fade of 2000 ms lasts 493–612 ms. 1235 fades and 99 shakes in the game's scripts |
| `b005405cc`              | `Game.js` `getPC(slot, true)` counts the dead, so loops over the living miss the last member. `r1775-getpc-alive-slot.test.js` pins the old law.   | `PartyHasItem` false for an item the last member holds, once the second is dead                     |
| `798691ec0`, `df8fd3bdd` | `HaveSpellRES` is false unless a spell is marked, and `HaveAnySpells` is never true (`StatTriggerLinks.js`).                                       | False for a memorised spell. 156 uses in 30 scripts, 31 uses in 19                                  |
| `6ec14ad38`              | An invisible caster sees nobody through `See(NearestEnemyOf(Myself))`.                                                                             | 1 when visible, 0 when invisible, same enemy                                                        |
| `282f8c040`, `ce1d9b8b5` | Weapon, shield and helmet take their colours from the wrong byte (`CharAnimations.js`).                                                            | Gradient 0 for all three. 648 items of the game colour these parts                                  |
| `31bd34e3e`              | Putting on a ring, boots or an amulet removes the shield from the figure (`Inventory.js`).                                                         | Shield look `C2` becomes empty for all three                                                        |
| `a8370210f`              | Hiding always succeeds on a spot darker than 43.                                                                                                   | The formula gives 33 million where 25–34 is right                                                   |
| `a614007a1`              | Sobering up below zero makes a character fully drunk.                                                                                              | 0 less 10 gives 100                                                                                 |
| `2035b3004`, `583b63806` | The left and top edge of a small creature's tile cannot be clicked (`Selectable.js`).                                                              | The corner answers no                                                                               |

**Found on the way, in our own BOLT-1 repair.** Upstream's "bounce" only turns the picture inside a wall, the bolt flies on.
`#startRun` takes each such turn for a new run, so a bolt that crosses a wall can strike again: 22 of 166 such throws hit two or
three times, none of 234 over open ground. Once per flight, as in the patch, repairs it. A real bounce exists in neither engine.

## Probably needed: read, not run

- `98ef971b4` the silenced still speak: no check in `verbalConstant`, `playSelectionSound`, `playWarCry`.
- `01e142454` a long frame clamps the wrong fade counter. One long frame did not leave the fade stuck here.
- `44309c182` the digits of the keypad do not choose replies. `f3a9faa71` hotkeys work during a dialogue.
- `49a5a7cd8` pressing Rest right after the protagonist dies can cancel the death window.
- `481646c7c` the order of the spell bar changes when a copy is spent.
- `fe94daaa3`, `05c535b34` the choice and release of a weapon that breaks. `28627ede5` names over the dead.
- `a9b5c01ba`, `de56f7bb9` paper dolls of gnomes, dwarves and halflings: our rows are the old ones, the 19 files looked up exist.
- `e8dc279d6` `ChangeAnimation` keeps only hit points and direction (32 uses). `9469a64cd` an emptied pile stays the current one.
- `ab2e87a1a`, `a25a2ed4a` bumping: a round of its own.
- `4cf52e14d` dimmed replies: a new option, a matter of taste.

## Not needed

- `9233ad370` mono music: all 546 pieces of BG2:EE are stereo.
- `0152f25cf` `NextTriggerObject` in dialogues: no dialogue of the game uses it; scripts (120 uses) are handled here.
- `1493343de` is for IWD2. `1085956e2`, `f65b4695f`, `4cb6dabab` are handled here already.

Not compared with our code: `a1bb2a7ee`, `c02a353a1`, `5082aa9e2`, `3e693993e`, `fafdfe46c`, `11f7cc289`, `5d62b59fc`,
`4b73819a1`, `f74183a3a`, `8dc80855a`, `78774c4be`.

## GemRB 0.9.6

From the [milestone](https://github.com/gemrb/gemrb/milestone/12) and the
[release checklist](https://github.com/gemrb/gemrb/issues/2466), read on 2026-12-25.

- **Done:** 151 of 152 items are closed, 150 as completed and one as not planned. A commit or merged pull request names 130 of the
  150; for the other 20 no such link was found, which does not mean that they are unfixed.
- **Left:** only the checklist itself. Development is ticked off, and so are all playtests but one ("ideally a full game
  runthrough"). Open: roadmap, news, version number (still `0.9.5-git`), tag, packages, announcements.
- **Moved to 0.9.7:** 26 issues, among them the missing impact of Firestorm and Meteor Swarm (#896), projectiles aimed at
  things other than sprites (#1945), modal abilities that start at once (#331) and Irenicus's pulsing (#2382).
- **Without a milestone:** the self-copying bolt of the Enhanced Edition's own `lightb.pro` (#2443), and pull request #2703 with
  13 corrections to how creatures look, bg2 included. The second is worth reading once it is merged.
