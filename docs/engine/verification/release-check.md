# Release check — pictures looked at once per release

Port addition, host tooling (owner request, 2026-12-24): GemRB has no counterpart.

`npm run release:check` sets up 150 named moments of BG2:EE and draws each one into
[`_release_pictures_/`](../../../_release_pictures_/README.md). The committed pictures are the expected ones: the
check fails when a new picture differs, when one could not be taken, or when a scene has no committed picture yet.
Git then shows what changed, before and after, and committing a new picture approves it (owner request).

There are three sets:

- **windows**: every window of the game in the states a player meets, from the menu and character creation to
  shops, options and the dead member's inventory.
- **gameplay**: places by day and night, talk, and fights with random foes and gear. Six single casts
  (`cast-*`) are strips of twelve moments, like the set below: one picture at a fixed time can miss the spell.
- **spells**: fights with two spells each (owner request), one from a mage and one from a priest, so that every
  kind of effect is seen: flight, impact, ground, aura, summons. Such a picture is a strip of twelve moments of the same
  fight, 0.4 to 7.5 seconds after the order.

## Use

| What                            | Command                                                                      |
| ------------------------------- | ---------------------------------------------------------------------------- |
| Everything, about 40 minutes    | `npm run release:check`                                                      |
| One set                         | `npm run release:check -- windows`                                           |
| Some scenes                     | `npm run release:check -- temple "cast-*"`                                   |
| What there is                   | `npm run release:check -- --list`                                            |
| Keep the new pictures           | commit them, after looking                                                   |
| Refuse a new picture            | `git checkout _release_pictures_/temple.webp _release_pictures_/temple.json` |
| The page again, no new pictures | `npm run release:check -- --report`                                          |
| Go on after a stop              | `npm run release:check -- --since 2026-12-25T19:43`                          |

Two games run at once (`--jobs N`); three together can pass the memory guard's 4 GB, which stops everything.

It needs the local BG2:EE install, `cwebp` and Playwright's Chromium. Do not edit engine or host files while it
runs with `--url` on a development server: the page reloads and the scene is lost.

`grb-tmp/release-check/index.html` has all of them on one page. Failed and changed pictures come first. The changed part has a
frame, and the committed picture shows while the pointer is over the new one. Below each picture is what the engine
logged and what does not fit in its windows, without what [known issues](known-issues.md) explains. Look at every
changed picture before committing it: the check knows that a picture changed, not whether it is right.

## Why the same moment gives the same picture

- The scene starts from a [prepared save](debug-saves.md), or from the main menu. `fight-<number>` is a random
  fight: the number decides the foes, their gear and the place.
- Time stands still until the scene lets it pass, sixty even frames a second, however slow the machine is.
- Every die starts from the same number when the scene begins. While the game loads, all dice show one face,
  because creatures come in side by side and roll in another order each time.
- Sound is off, since some speech is waited for in real time.
- Filters, sharp text, outlines, grain and the networks are off in every scene (owner request): one pixel of the game is one pixel
  of the picture. The [gallery](../../../_engine_gallery_/README.md) shows the game with them.

Every picture goes through the same WebP encoder, so the same drawing gives the same file. Up to 40 pixels may
still differ by more than 12 steps of a colour channel, for the sake of other graphics hardware. The committed file
then stays, so git shows only real changes.

## Add or change a scene

Scenes are in [`release-scenes.mjs`](../../../tools/release-scenes.mjs): a name, a title, a save and steps. A step is
one of `key`, `click`, `right`, `mouse`, `wheel`, `drag`, `type`, `hold`, `play` (milliseconds of game time), `talk`
(answers whoever speaks to the party, because a conversation stops the fight behind it) and `run` (a function in the page). Take the picture, look at it, and commit both files the tool writes: the picture
and the setup beside it. [`release-check.test.js`](../../../scripts/release-check.test.js) runs with
`npm test` and fails when a scene and its committed setup are no longer the same.

`npm test` cannot draw the pictures itself: that takes a browser, the game's files and half an hour.
