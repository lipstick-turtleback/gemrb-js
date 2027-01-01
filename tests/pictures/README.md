# Picture check — does the engine draw every state of the world right?

Port addition, host tooling (owner request, 2026-12-24): GemRB has no counterpart.

`npm run release:check` sets up 295 named moments of BG2:EE, BG1:EE and IWD:EE and draws each one into
[`tests/pictures/approved/`](approved/README.md). The committed pictures are the expected ones: the
check fails when a new picture differs, when one could not be taken, or when a scene has no committed picture yet.
Git then shows what changed, before and after, and committing a new picture approves it (owner request).

What the games themselves look like is in [`originals/`](originals/README.md): screenshots of the Enhanced Editions, the target the
engine's look is compared with, by eye. The check does not read them.

The game runs on [a bare page](page/bare-page.js): the engine, SDL, the files and [`host`](../../packages/host/README.md), which
is also what the web page runs it with. There is no toolbar, no setting and no finer picture, so a mistake in those cannot fail
a test of the engine, and none of them can hide one. `node tests/pictures/page/server.js` serves it to look at.

Which places the picks actually cover is a question of its own:

```sh
npm run pictures:coverage -- --game iwdee          # every zone of the install, with the scenes that draw it
npm run pictures:coverage -- --game bg2ee --undrawn # only the zones no scene opens
npm run pictures:coverage -- --game iwdee --json _tmp_/coverage.json
```

The zone list comes from the mounted `chitin.key` (`@gemrb-js/zone-check`), so it is never a table
that drifts; a scene is credited with the area of the save it starts from. IWD:EE, at the time of
writing: 173 zones, 7 drawn. The number is the measure of how much of a game the check sees, and it
belongs in a round's notes when scenes are added.

Select a game with `--game`. The filter also applies to names, sets, `--list` and `--short`.

```sh
npm run release:check -- --game iwdee
npm run release:check -- --game bgee
npm run release:check -- --game bg2ee
npm run release:check -- --game iwdee --list
npm run release:check -- --game iwdee iwdee-autopause
```

All three auto-pause pictures use the host's first-run settings. The setup file records
`firstRun: true` for these scenes. Fights use a fixed configuration with automatic pauses
disabled so a pause cannot interrupt the action.

There are five sets.

- **iwdee** covers the options, feedback, auto-pause, enhancements, hidden settings,
  gameplay, spellbooks, portrait picker and journal in Easthaven. It also checks
  equipped inventory, trading and identification at Conlan’s smithy, pickpocketing
  at the inn, stealth and a trapped offering box in the Vale of Shadows, and the end of
  the game: the party falls in Easthaven and the death window asks LOAD or QUIT (IWD:EE
  ships no party-death film, so the window follows at once). The menu and a new
  character are drawn page by page as BG2:EE’s are (`iwdee-menu*`, `iwdee-create-*`):
  the seven-step Character Generation window, gender, appearance, race, class,
  alignment and the roll of the dice. The campaign's chapter hubs are drawn in the
  order it walks them — Kuldahar Pass, the Vale of Shadows, the Temple of the
  Forgotten God, Dragon's Eye, the Severed Hand, Dorn's Deep and Wyrm's Tooth —
  so twenty-three of the install's 173 zones have a picture (`npm run pictures:coverage`),
  while all 173 are proved to load and draw a floor headlessly (`npm run zones:audit`,
  and one picture of every floor with `npm run zones:sheet`).

```sh
npm run release:check -- --game iwdee 'iwdee-shop*' iwdee-inventory iwdee-identify
npm run release:check -- --game iwdee iwdee-stealth iwdee-find-traps iwdee-pickpocket
```

- **windows**: every window of the game in the states a player meets, from the menu and character creation to
  shops, options and the dead member's inventory.
- **gameplay**: places by day and night, talk, and fights with random foes and gear. Six single casts
  (`bg2-cast-*`) are strips of twelve moments, like the set below: one picture at a fixed time can miss the spell.
- **spells**: fights with two spells each (owner request), one from a mage and one from a priest, so that every
  kind of effect is seen: flight, impact, ground, aura, summons. Such a picture is a strip of twelve moments of the same
  fight, 0.4 to 7.5 seconds after the order.
- **bg1**: BG1:EE has windows, colors and tables of its own, so thirty-four moments of it are drawn too: menu, character creation, windows, stores, places, a
  lightning bolt, and one place of Siege of Dragonspear. Its options pages, save and load lists and the quit question are
  drawn as BG2:EE's and IWD:EE's are, so all three games' window layouts are judged side by side. They are left out, with a line that says so, where BG1:EE is not installed, and on
  a page of `--url`, which has one game (`npm run release:check -- bg1 --url …` for a page with BG1:EE). An area with a film is
  not among them: a film plays by the real clock, so no two pictures of it are alike.

## BG2:EE movement and light

Run `npm run release:check -- --game bg2ee bg2-party-passage bg2-projectile-glow`.
Read each strip from left to right, then down.

- [Party passage](approved/bg2-party-passage.webp) isolates two companions on the Promenade.
  The stationary one waits until contact, moves aside, then returns after the other passes.
- [Projectile glow](approved/bg2-projectile-glow.webp) follows the BG2:EE BGLRY projectile over the Docks.
  The white glow stays round and separate from the sparks. In frames 3–5 the bright core
  passes in front of the barrels without a diagonal cut (FLIGHTWALL-1).

The [cutscene test](../../packages/engine/test/map-update.test.js) counts steps and path requests.
The [travel test](../../packages/engine-docs/test/world/worldmap.chance.test.js) checks which
destinations are reachable after an ambush. Neither result can be read from a still picture.

## Use

| What                            | Command                                                                                        |
| ------------------------------- | ---------------------------------------------------------------------------------------------- |
| Everything, about 30 minutes    | `npm run release:check`                                                                        |
| Thirteen that touch every part  | `npm run release:check -- --short`                                                             |
| One set                         | `npm run release:check -- windows`                                                             |
| Some scenes                     | `npm run release:check -- bg2-temple "bg2-cast-*"`                                             |
| What there is                   | `npm run release:check -- --list`                                                              |
| Keep the new pictures           | commit them, after looking                                                                     |
| Refuse a new picture            | `git checkout tests/pictures/approved/bg2-temple.webp tests/pictures/approved/bg2-temple.json` |
| The page again, no new pictures | `npm run release:check -- --report`                                                            |
| Go on after a stop              | `npm run release:check -- --since 2026-12-25T19:43`                                            |
| The notes nobody has judged yet | `npm run pictures:notes`                                                                       |

Two games run at once (`--jobs N`); three together can pass the memory guard's 4 GB, which stops everything.

It needs the selected local games (including the expansion for BG1:EE), `cwebp` and Playwright's Chromium. Sources may be edited while it runs, but those in
`src/`: the page is bundled once, at the start.

**Before a commit** `npm run check:changed` draws the short set when something changed that the pictures show: the engine, SDL,
the host package, the files or the prepared moments. It takes two minutes.

When an intentional change affects a picture, first compare against the last commit and inspect
the difference. Stage only reviewed pictures and their setup files. The explicit
`--staged-pictures` option takes a snapshot of the Git index before drawing and uses
that tree for comparison, with the same pixel thresholds and failure rules.
It never stages or commits files. Ordinary runs still compare with HEAD.

```sh
npm run release:check -- --staged-pictures bg2-party-passage bg2-projectile-glow
npm run check:all -- --staged-pictures
```

**The real web page** must give the same pictures when all it adds is switched off. This proves that the finer pictures leave the game alone. One moment differs on purpose, `tab-names`: there the page lays a light around everybody while Tab is held.

```sh
GRB_DEV_GAME="<folder of the game>" npm run dev -- 8091
npm run release:check -- --url http://localhost:8091
```

Here an edited file does matter: the page reloads, and the scene is lost.

`_tmp_/release-check/index.html` has all of them on one page. Failed and changed pictures come first. The changed part has a
frame, and the committed picture shows while the pointer is over the new one. Below each picture is what the engine
logged and what does not fit in its windows, without what [known issues](../../docs/engine/verification/known-issues.md) explains. Look at every
changed picture before committing it: the check knows that a picture changed, not whether it is right.

**Notes.** Each picture stores what the measuring tool found while it was drawn (`approved/<id>.json`), so the
sanity checks can be read back without drawing anything. `npm run pictures:notes` prints the notes that no row of
[`src/known.js`](src/known.js) explains yet — text cut, text taller than its box, a control that leaves its window, a
button whose centre does not answer, two buttons that cover each other — one line each with the scene it came from,
and one line of totals (today: none). `--art` adds the buttons whose art is another size than their frame, `--log` the
log lines no known issue explains, `--all` the explained ones too, and a scene id or prefix narrows it down. A note
that is the game's own data goes into `known.js` with its numbers and the file that says so; a note that is not goes
into the [found-issues ledger](../../docs/engine/found-issues.md) and gets fixed.

## Why the same moment gives the same picture

- The scene starts from a [prepared save](../../docs/engine/verification/debug-saves.md), or from the main menu. `fight-<number>` is a random
  fight: the number decides the foes, their gear and the place.
- Time stands still until the scene lets it pass, sixty even frames a second, however slow the machine is.
- Every die starts from the same number when the scene begins. While the game loads, all dice show one face,
  because creatures come in side by side and roll in another order each time.
- Sound is off, since some speech is waited for in real time.
- Filters, sharp text, outlines, grain and the networks are not even loaded (owner request: off): one pixel of the game is one
  pixel of the picture. The [gallery](../../gallery/README.md) shows the game with them.

Every picture goes through the same WebP encoder, so the same drawing gives the same file. Up to 40 pixels may
still differ by more than 12 steps of a colour channel, for the sake of other graphics hardware. The committed file
then stays, so git shows only real changes.

## Add or change a scene

Scenes are in a file for each game, [`scenes-bg2ee.js`](src/scenes-bg2ee.js) and [`scenes-bg1ee.js`](src/scenes-bg1ee.js): a name, a title, a save and steps. A step is
one of `key`, `click`, `right`, `mouse`, `wheel`, `drag`, `type`, `hold`, `play` (milliseconds of game time), `talk`
(answers whoever speaks to the party, because a conversation stops the fight behind it) and `run` (a function in the page). Take the picture, look at it, and commit both files the tool writes: the picture
and the setup beside it. [`pictures.test.js`](test/pictures.test.js) runs with
`npm test` and fails when a scene and its committed setup are no longer the same.

`npm test` cannot draw the pictures itself: that takes a browser and the game's files.
