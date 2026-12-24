# Audit: the first full set of release pictures (2026-12-24)

**Method.** All 99 scenes of `npm run release:check` were photographed and looked at one by one. Labels were then
counted in the window files themselves: every text of every label of the 20 packs the game opens.

| ID            | Where                           | What                                                                                                                                                                                                                                                       |
| ------------- | ------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| LABELCASE-1   | options, records, stores, party | Some 90 different labels are written wholly in lower case in the text file, others on the same page in title case. The small-caps font shows the first kind as one row of small capitals, and the title font as a small letter ("information", "level up") |
| NAMEFONT-1    | Information, Level Up           | The name stands in another font than the class below it (the family of DUALNAMES-1)                                                                                                                                                                        |
| CGTITLE-1     | character creation, portrait    | "Appearance" stands in the small font, the titles of all other pages in the big one, in capitals                                                                                                                                                           |
| SAVECHAPTER-1 | Save and Load                   | Upstream writes the chapter of the running game beside every save, and only on the Save page. A save of chapter 2 is called "Chapter 6" once the game is there                                                                                             |
| KITRACE-1     | character creation, kits        | A half-elf may become a dwarven defender. Upstream looks for the kit's shown name among the row names of `clsrcreq.2da`, finds none, and asks about the class instead                                                                                      |

Found in the logs of the retaken scenes:

| ID          | Where       | What                                                                                                                                                                          |
| ----------- | ----------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| FILMMUSIC-1 | after films | The music does not go on. `HardEnd` clears the playlist's name, and `Start` after the film builds the file name from it: "/A". The place stays silent until its music changes |

**Scenes that did not show what they promise**: `menu` (the opening film), `underdark`, `nine-hells`, `chapter-text` (films),
`watchers-keep` (the chapter screen), `zoomed-in` (one step only), `priest-book` (a member without spells),
`dialog-in-the-rain` (a talk over the chapter screen), all spells (the caster ended an order first).

**Clean.** Character creation, records, inventory, books, journal, maps, options, stores, places, talk and fights otherwise
showed no overlap, no cut text and no missing art.
