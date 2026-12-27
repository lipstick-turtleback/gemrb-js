# Audit: Baldur's Gate: Enhanced Edition, played from Candlekeep through the Nashkel mines — 2026-12-27

Owner request: play from Candlekeep through the Nashkel mines and fix what breaks. The [second audit](audit-bgee-gameplay-2026-12-27.md) tried each
area, item and dialogue for itself. This one plays the story.

## Method

- A **player by script** (`tests/integration/src/player.js`). It opens the real windows, and only presses keys and points and clicks where a
  person would. A second of the game takes a few milliseconds, and a picture of the screen can be taken at any moment.
- **The way:** creation of a hero, Candlekeep with its small tasks, the ambush, the Lion's Way, Friendly Arm, Beregost, Nashkel, the four levels of the
  mines, Mulahey, out through the valley in the east, and the reward of Berrun Ghastkill. Saved and loaded some 40 times on the way.
- **The party:** a fighter of the player's own, Imoen, Khalid, Jaheira, later Minsc and Xan.
- **Help that a player does not have:** 9,000 XP for each member on the Coast Way (so level 3 and 4), and 2,500 gold in Nashkel to raise Imoen.
- **Not covered:** the browser (nothing here was tried in it), sound, side quests off the way, other classes for the hero, chapters 3 to 7.

## Findings

| ID            | Sev | What was wrong                                                                                                                                                                                                 |
| ------------- | --- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| WMAPHERE-1    | P1  | After the ambush the story could not go on by the map: it still set out from Candlekeep, since a script had carried the party away, and no way led from there.                                                 |
| EXITNEAR-1    | P1  | Houses that could not be entered or left. Where the ground in the doorway is blocked, the walk ends beside it, and nothing happened. Of 1,039 exits in 505 areas, 316 had such a spot and 17 had nothing else. |
| LETTERKEYS-1  | P2  | No letter worked as a key for the whole session when the browser had given no refresh rate, as after a start with a stalled page: the driver takes 0 Hz for a failure and leaves the input of text on.         |
| ELSEWHERE-1   | P2  | With one member in a house and the others in the street, all selected, no click on a way out did anything, and one on the ground sent the absent ones along on their own map.                                  |
| LEAVEDLG-1    | P2  | Who was sent away in BG1:EE kept the dialogue of a member, not the parting one, and so could not be asked back.                                                                                                |
| MAINHAND-1    | P2  | A sword dropped on the figure went into the off hand while the main hand was empty, and the hero fought with a fist.                                                                                           |
| HOVER-STILL-1 | P2  | A click with the pointer at rest went to whoever stood there earlier, since the view scrolls and people walk.                                                                                                  |
| NEWHP-1       | P3  | A new hero with a constitution above 14 began the story wounded: the bonus went to the maximum only.                                                                                                           |
| FIRSTHP-1     | P3  | A new hero could begin with one hit point. The first level gives the full die in Baldur's Gate, but upstream asks for the old edition only.                                                                    |
| XPROW-1       | P3  | A picked lock paid the experience of a disarmed trap and the other way round. The table of BG1:EE has these rows in another order, and they were read by number.                                               |
| ITEMDIAL-1    | P3  | The page of every item without an action had a button without a word, which talked to the item. The table of items that talk answers `-1` here for all others, `*` in the other games.                         |
| WMAPNAMES-1   | P3  | The maps of BG1:EE had no notes, the names in the wrong font, and only two of eight arrows.                                                                                                                    |
| BGEE-MODAL-1  | P3  | A thief who looked for traps said "Thanks, Kava.": the texts for lasting actions were numbers of BG2.                                                                                                          |
| RAISEDGREY-1  | P3  | The portrait of a hero raised from the dead stayed grey.                                                                                                                                                       |
| OFFHAND2H-1   | P4  | Open: something can be put into the off hand while a two-handed weapon is held.                                                                                                                                |
| DEATHHUD-1    | P4  | Open: the borders sometimes stand around the window that says the hero is dead, and sometimes do not.                                                                                                          |

All but the last two are fixed, each with a test ([ledger](../../found-issues-archive.md)).

## Looked at and right

- **Mulahey** speaks, says to take his letters, calls ten minions when one does, offers to surrender when hurt, and calls ten more when he is spared. Both
  calls are in his dialogue (`MULAHE`, states 2, 6 and 8).
- The letters bring chapter 3 with its picture and text, and the journal gets "Confronting Tranzig" and "Return to Nashkel". The mayor pays 900 gold.
- Hold Person, Minsc's Berserk (15 hit points more, no paralysis), swords that break, eight traps, the ambush at rest, morale, the end of the game when the hero dies and the load
  from that window.
- Rest is refused in a fight and when the party is scattered, each with its message. The guard before the mine steps aside only when spoken to.
- Lines in the log that belong to the data: "Invalid entrance 'FROMMAP' for area AR5400", "Nonexistent random item", scripts that some areas name and no file holds.
- Lines 54892–54894 of `magesch.2da` (the wild mage) are BG2's numbers. No page shows them.
