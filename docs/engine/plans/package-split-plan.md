# Splitting the project into packages — a plan

Owner request (2026-12-26): the project has outgrown one big block. The web page, the upscalers, the shadow finder, the SDL
stand-in, the engine docs and the gallery become projects of their own, each with its own tests, apart from the Infinity Engine
itself. The readers of game data become one too. The web page is the main project: it goes to Vercel and uses all the others. After a
change to the upscalers, nobody should have to run the engine's tests.

**Status: under way since 2026-12-26** on the branch `split-into-packages`; all twelve steps are done. The numbers here were measured
before the first change, at `8b1b90a95`.

## The goal: libraries that others can use

The upscalers, the shadow finder, the screen filters, the SDL stand-in and the readers of Infinity Engine files are useful without this
game. Somebody who enlarges icons, wants an old screen's look over their own game, ports an SDL program to the browser or writes an editor
for mods should be able to install just that. Playing Baldur's
Gate II in a browser is then one program that uses them, not the reason they exist.

So each of these five has, before its step counts as done:

- **a small public surface:** the few functions that others call, listed in `exports`; the rest is private;
- **a README** that explains it to somebody who has never heard of this project;
- **an example** that runs without the game and without its files;
- **no name from this project** in what goes in and out: pixels, bytes and plain values, not our sprites or stores;
- **a version, and a list of changes** once it is published. The scope `@gemrb-js` on npm has to be registered first.

| Library          | In one line                                                                                 |
| ---------------- | ------------------------------------------------------------------------------------------- |
| `upscalers`      | `enlarge(pixels, width, height)` and its stronger relatives                                 |
| `shadow-finder`  | Pixels of an icon in, the mask of its painted shadow out                                    |
| `screen-filters` | A finished picture in, the same picture with a filter over it out: any canvas, any game     |
| `sdl`            | The part of SDL2 that a C program's port needs, on a canvas or in Node                      |
| `formats`        | Open a game folder, list what is in it, read a picture, sound, table, item, spell or dialog |

## In short

- **One repository, many packages**, all named `@gemrb-js/…`. Each has its own `package.json`, sources, tests, docs and
  [license](#licenses). Any of them can move to a repository of its own later; [why not now](#one-repository-or-several).
- **The web page is on top.** It uses the packages, and nothing uses it except the gallery and a few tools.
- **The engine is already clean.** Nothing in `packages/engine/src` imports the page, SDL or a platform. The mess is around it:
  in `apps/game`, in the tests, and in scripts that expect fixed folders.
- **First the tools, then the moves.** Step 1 brings a command that runs only the tests a change can break, and a gate that keeps
  packages apart. Without them, moved files would soon grow together again.
- **Easy packages first, the hard one last.** The filters and upscalers import nothing from the engine. The data readers are used
  by about 3,500 imports, so they are the largest move.

## What is tangled today

| Part                                  |                   Source |       Tests | The problem                                                                                                        |
| ------------------------------------- | -----------------------: | ----------: | ------------------------------------------------------------------------------------------------------------------ |
| `packages/engine`                     | 535 files, 254,000 lines | 1,439 files | 33 test files also test the page, SDL, a platform or a script                                                      |
| `apps/game`                           |   78 files, 17,100 lines |    51 files | Page, upscalers, shadow finder, filters and debug scenarios in one flat folder, without a `package.json`           |
| `packages/sdl`                        |    13 files, 6,300 lines |    13 files | Clean. But what feeds it in the browser is in `platform-web`                                                       |
| `packages/platform-web`               |    19 files, 3,600 lines |    19 files | Files and time mixed with SDL; one test imports from `apps/game`                                                   |
| `training`                            |    25 files, 1,650 lines |     4 files | Takes the network and the shadow rules out of `apps/game`                                                          |
| `docs/engine/mechanics`, `docs/tests` |                101 pages |   355 files | How the engine works, next to the log of the port; `rendering.md` is mostly about the page's pictures              |
| `scripts`, `tools`                    |                        — |    51 files | Test guard, port gates, doc gates and page tools together; most have folder names written into them                |
| Gallery and picture check             |       5 files in `tools` |     2 files | Two different things that share code: one shows the game at its best, the other proves that the engine draws right |

Two more things stand in the way of any move:

- **280 files name `_blobs_`**, most by a path relative to themselves. Each breaks when it moves.
- **Tests that read source as text.** 22 engine tests name `apps/game`. No import shows such a tie.

## The packages

An arrow in the last column means "may import". Nothing else is allowed, and there are no circles.

| Package                            | Folder                            | What is in it                                                                                                                   | May import                                        |
| ---------------------------------- | --------------------------------- | ------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------- |
| `@gemrb-js/formats`                | `packages/formats`                | The readers of Infinity Engine files, and the streams, palettes and sprites they need. Ported from GemRB                        | → nothing                                         |
| `@gemrb-js/game-profiles`          | `packages/game-profiles`          | Per-game layout and string corrections                                                                                          | → nothing                                         |
| `@gemrb-js/engine`                 | `packages/engine`                 | The GemRB port, without those readers                                                                                           | → formats, game-profiles                          |
| `@gemrb-js/sdl`                    | `packages/sdl`                    | The SDL2 stand-in, its renderers, and its browser side: video, sound, input, gamepad                                            | → nothing                                         |
| `@gemrb-js/platform-node`          | `packages/platform-node`          | Files and compression on Node                                                                                                   | → formats                                         |
| `@gemrb-js/platform-web`           | `packages/platform-web`           | Files, saves, compression, time and movies in the browser                                                                       | → formats, engine                                 |
| `@gemrb-js/upscalers`              | `packages/upscalers`              | Pixels in, larger pixels out: xBR, the small network, Real-ESRGAN and its numbers, smooth edges                                 | → nothing                                         |
| `@gemrb-js/shadow-finder`          | `packages/shadow-finder`          | Pixels in, shadow mask out: the network, its numbers, and the rules used without it                                             | → upscalers                                       |
| `@gemrb-js/finer-pictures`         | `packages/finer-pictures`         | Brings both into the running game: window art, icons, outlines, glows, soft shadows, the worker, kept pictures, the preparation | → engine, sdl, upscalers, shadow-finder           |
| `@gemrb-js/screen-filters`         | `packages/screen-filters`         | The filters over the finished picture, and their shaders                                                                        | → nothing                                         |
| `@gemrb-js/scenarios`              | `packages/scenarios`              | Prepared parties, fights and saves, which the page, tools and tests share                                                       | → engine                                          |
| `@gemrb-js/host`                   | `packages/host`                   | What any program around the engine needs: its windows connected (`gui-window`), and the loop that runs and draws the game       | → engine                                          |
| **`@gemrb-js/game`**               | `apps/game`                       | **The main project:** the web page with its boot, menus, dialogs, the installable app and test pages. Goes to Vercel            | → all above except platform-node                  |
| `@gemrb-js/engine-docs`            | `packages/engine-docs`            | How the Infinity Engine works, and the tests that prove each page                                                               | → engine, sdl, platform-node                      |
| `@gemrb-js/shadow-finder-training` | `packages/shadow-finder-training` | Teaches the shadow finder. Stays out of the workspaces, so nobody gets TensorFlow.js with the game                              | → shadow-finder, formats, platform-node, test-kit |
| `@gemrb-js/test-kit`               | `packages/test-kit`               | Memory guard, reporter, limits, and the one place that knows where game files are                                               | → nothing                                         |
| `@gemrb-js/integration`            | `tests/integration`               | Tests that need several packages at once, such as the engine's SDL driver on our SDL                                            | → any                                             |
| `@gemrb-js/picture-check`          | `tests/pictures`                  | The engine's own picture test: 156 moments of the game in original quality, with the approved pictures                          | → engine, sdl, platform-web, host, scenarios      |
| `@gemrb-js/gallery`                | `gallery`                         | Pictures and videos for the README and the gallery, and what takes them                                                         | → game, scenarios                                 |

```
 upscalers ──► shadow-finder ──┐        (an arrow points to the user of a package)
     └─────────────────────────┤
 sdl ──────────────────────────┼──► finer-pictures ──┐
 formats ──► engine ───────────┘                     │
   ├──► platform-web, host, scenarios ───────────────┼──► game (the web page) ──► gallery
   ├──► platform-node                 screen-filters ┘
   └──► engine-docs

 engine + sdl + platform-web + host + scenarios ──► picture-check   (no page, no enhancement)
```

### Why the pictures are three packages, not one

"The upscalers" are two kinds of code. One takes pixels and gives pixels, and knows no game. The other wraps the engine's drawing
calls and decides what is enlarged, when, and what is kept. Only the first kind can be free of the engine, and it is also the part
you experiment with most. So it stands alone, and `finer-pictures` joins it to the game.

### The web page is the main project

- `npm run dev`, `npm run build:site` and `vercel.json` stay at the root and mean the page, as now. Vercel goes on publishing `dist/site`.
- The build collects what the packages bring: code, the worker, and the numbers of both networks. **Their addresses stay the same**, so
  an installed page and its kept pictures go on working.
- `.vercelignore` leaves out folders that the page does not need. The gallery, the docs, the training and `tests/` join it. An ignored
  package is missing when Vercel runs `npm ci`, so step 1 tries the build in a copy without those folders.

### The gallery and the picture check are two things

|                | Picture check                                                                    | Gallery                                                                                            |
| -------------- | -------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------- |
| Asks           | Does the engine draw every state of the world right?                             | How good can the game look?                                                                        |
| Enhancements   | None: one pixel of the game is one pixel of the picture                          | All of them                                                                                        |
| Clock and dice | Held still, so the same moment gives the same picture                            | Running                                                                                            |
| Belongs to     | The engine's tests                                                               | The README and the gallery                                                                         |
| Now            | `release-check`, `release-scenes`, `release-stage`, `_release_pictures_` (50 MB) | `engine-gallery`, `gallery-collage`, `_engine_gallery_`, `_gameplay_videos_`, `docs/media` (61 MB) |

The check already switches off every filter, outline, grain and network. But it does so in the full web page, which it opens in a
browser, so a mistake in a menu of the page can fail a test of the engine. After the split it opens a bare page: the engine, SDL,
files and `host`, and no enhancement even loaded.

`host` is what makes this honest. The page and the check must run the game by the same code, or the check would prove something that no
player sees. Today that code is `gui-window`, which already uses nothing of a browser, and a part of the 1,900 lines of `boot` in
`main.js`.

### The folders at the top

Owner request (2026-12-26): better names and a better order. Six folders with underscores around their names stand at the top, and their
names do not say who uses them. Each goes to the project it belongs to:

| Now                           | Then                       | In git | Step |
| ----------------------------- | -------------------------- | ------ | ---: |
| `_release_pictures_`          | `tests/pictures/approved`  | yes    |    8 |
| `_engine_gallery_`            | `gallery/pictures`         | yes    |    9 |
| `_gameplay_videos_`           | `gallery/videos`           | yes    |    9 |
| `docs/media`                  | `gallery/collages`         | yes    |    9 |
| `_original_game_screenshots_` | `tests/pictures/originals` | yes    |   12 |
| `port-manifest*.json`         | `docs/engine/ledger`       | yes    |   12 |

`_blobs_`, `_refs_` and `_tmp_` keep their names. This plan first wanted `games` and `references` for them. But the owner asked for
`_tmp_`, `training/_input_` and `training/_output_` on 2026-12-26 so that a name shows what is not part of the code. That is a rule worth
keeping: **an underscore means local files that git ignores.** The one exception is GemRB's archive in `_refs_`.

What is left at the top besides those three: `apps`, `docs`, `gallery`, `packages`, `scripts`, `tests`, `tools`. (`training` was there too, until 2026-12-27.)

### Where each file of `apps/game` goes

| To               | Files                                                                                                                                                                                                                                                                                                                                                           |
| ---------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `upscalers`      | `enlarge`, `doubler`, `smooth-edge`, `compact-network`, `shaders/cnn-x2-ul`, `networks/real-esrgan-general-x4v3.bin`                                                                                                                                                                                                                                            |
| `shadow-finder`  | `shadow-network`, the rules in `icon-shadow` (`findShadow`, `plausible`), `networks/shadow-finder.bin`                                                                                                                                                                                                                                                          |
| `finer-pictures` | `window-art`, `window-scale`, `fine-frames`, `fine-shapes`, `icon-line`, `icon-shadow` (the part that draws), `outline`, `outline-card`, `creature-edges`, `button-outline`, `picture-cache`, `twin-store`, `pixel-planes`, `frame-budget`, `render-stats`, `scale-client`, `scale-host`, `scale-worker`, `prepare-pictures`, `prepare-figures`, `prepare-game` |
| `screen-filters` | `shader-post`, `shader-lib`, the other `shaders/`                                                                                                                                                                                                                                                                                                               |
| `scenarios`      | `debug-saves`, `debug-save-recipes`, `random-fights`, `random-hero`, `dev-entry`, `debug-training`                                                                                                                                                                                                                                                              |
| `host`           | `gui-window`, and from `main` the part of `boot` that connects and runs the game                                                                                                                                                                                                                                                                                |
| stays            | `main`, `page-chrome`, `stored-config`, dialogs, wizard, picture viewer, `film-grain`, `fight-files` and the other warm-ups, save transfer, `pwa`, `service-worker`, `harness/`                                                                                                                                                                                 |

Each test goes with the file it tests. So do the tools: `pack-network` to `upscalers`, `compare-networks` to `finer-pictures`,
`open-finder` and `icon-shadow-sheet` to `shadow-finder` or `finer-pictures`, by what they import.

### Knots to untie on the way

| Knot                                                            | Way out                                                                                               |
| --------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------- |
| `shadow-network` takes `fromHalf` from `compact-network`        | A small file for half floats in `upscalers`; that is the arrow between the two                        |
| `creature-edges` binds a switch in the page's settings          | The package offers `setEnabled`; the page binds its own switch                                        |
| `prepare-game` imports the browser's compression                | The page passes it in                                                                                 |
| `sdl-video` creates the engine's `SDL20VideoDriver`             | It is in `host`; `sdl` opens a canvas and knows no driver                                             |
| The worker fetches `../networks/<name>.bin`                     | The build and the dev server put both files at the same addresses as today                            |
| `docs/tests` has one page of tests for every platform at once   | `platform-interface.seams.test.js` goes to `integration`                                              |
| Training takes the icon list and a PNG writer out of `tools`    | Solved on 2026-12-27: it is a package, reads the icons with `formats` and has a PNG writer of its own |
| The picture check takes the first settings from `stored-config` | It gets a settings text of its own, so a new default of the page changes no picture                   |
| The picture check takes its browser helpers from the gallery    | They go to `test-kit`, which both use                                                                 |

## Licenses

Everything is GPL-2.0-or-later today, because the engine is a port of GemRB. The web page, the SDL stand-in, the
upscalers, the training and the tools are the owner's own code, and all commits are by one author. So its license is the owner's to
choose. What a license can do depends on two questions: does the code import the engine, and does it carry over code of GemRB?

| Group                             | Packages                                                                                                          | What a license of its own means                                                                                                                                                |
| --------------------------------- | ----------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| **Stands alone**                  | `upscalers`, `shadow-finder`, `screen-filters`, `sdl`, `test-kit`                                                 | Free in full: anybody can use the package in a project that is not GPL                                                                                                         |
| **Own code that uses the engine** | `game`, `finer-pictures`, `scenarios`, `platform-web`, `platform-node`, gallery, picture check, training, `tools` | Its own files can be MIT. Together with the engine, as on the published page, the whole is under the GPL                                                                       |
| **From GemRB**                    | `formats`, `engine`, the engine docs that go with it, and `host`                                                  | Stays GPL. `host` takes the parts of the page that follow GemRB most closely, which leaves the page itself little to check. Others can use `formats` in programs under the GPL |

What to check before a license changes:

| Where                      | What is in it from others                                                                                                                                                                                                                                                |
| -------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `upscalers`                | Anime4K's numbers (MIT) and Real-ESRGAN's (BSD-3-Clause): both notices stay. `enlarge` follows Hyllian's xBR rules and was written anew from them (decision of 2026-12-24)                                                                                               |
| `screen-filters`           | Most shaders are MIT, BSD-3-Clause or public domain, and keep their notices. `crt-aperture` is GPL: its file stays so, or it leaves the package                                                                                                                          |
| `sdl`                      | It follows SDL's C files closely and names them. SDL has the zlib license, which asks for its notice where code was carried over; there is none today                                                                                                                    |
| The page, platforms, tools | Some files name lines of GemRB in their comments. To describe what GemRB does is fine; a file that carries over its code stays GPL. Look first at `gui-window` (115 such lines), `main` (90), the file reader of `platform-node` (18) and `video` of `platform-web` (17) |

- **Nothing changes for players.** MIT, BSD-3-Clause and zlib allow their code in a GPL program. The gain is for others who want an
  upscaler or the SDL stand-in without the engine.
- **The border protects the license.** The gate from step 1 refuses an import of the engine in the first group. The gate for license
  headers learns which license each package has; today it accepts only the GPL.
- **A license comes with its package**, in the step that makes it: a `LICENSE` file, the notices of others, `license` in `package.json` and
  the line in each file. Copies already published under the GPL stay under it.

This is how the code looks, not legal advice. For SDL a second look is worth it before the package is published on its own.

## Which tests run after a change

Two modes of one new command, `test:changed`:

- **While working:** only the changed package.
- **Before a commit:** the changed package and all that depend on it, directly or not.

Measured today, with the tests picked by hand:

| Tests                                                | Files | Tests run |         Time |
| ---------------------------------------------------- | ----: | --------: | -----------: |
| SDL                                                  |    13 |        94 |        0.4 s |
| Pictures, shadow finder and filters                  |    16 |       163 |        1.4 s |
| `platform-web`                                       |    19 |       106 |        2.5 s |
| Engine docs                                          |   355 |     1,483 |         16 s |
| All of `apps/game`, pictures included                |    51 |       324 |         25 s |
| Everything (`npm test`, beside the gates)            | 1,934 |    11,872 |        145 s |
| Picture check, 156 moments, not a part of `npm test` |     — |       156 | about 40 min |

What that means for each kind of change:

| You change           | Before the commit it runs                                                           | It skips                                                    |
| -------------------- | ----------------------------------------------------------------------------------- | ----------------------------------------------------------- |
| upscalers            | upscalers, shadow-finder, finer-pictures, game, gallery, integration, training      | engine, engine docs, SDL, platforms, picture check          |
| shadow finder        | the same without upscalers                                                          | the same, and upscalers                                     |
| screen filters       | screen-filters, game, gallery, integration                                          | almost everything                                           |
| the web page         | game, gallery, integration                                                          | everything else                                             |
| the gallery          | gallery                                                                             | everything else                                             |
| SDL                  | sdl, finer-pictures, game, gallery, engine docs, integration, picture check (short) | the engine's 1,400 test files                               |
| a page of the docs   | engine-docs                                                                         | everything else                                             |
| the engine           | everything that uses it, picture check (short)                                      | formats, upscalers, shadow finder, filters, SDL's own tests |
| formats              | everything that uses it, picture check (short)                                      | the same without formats                                    |
| test kit, root files | everything                                                                          | nothing                                                     |

So an upscaler change goes from 145 s to about 1 s while working, and to roughly 25 s before a commit. Most of those 25 s are tests
of the page that play the real game.

**The picture check has two sizes.** The full one takes 40 minutes, too long for each commit, and stays for releases and for steps of this
plan. A short set of about a dozen moments, chosen to touch each part of the drawing (day, night, fog, water, spells, windows, text),
should take some three minutes at today's pace. It runs when the engine or SDL changed. Which states of the world have no moment yet is a
list worth making; the test of the scene list allows 160, and that limit would grow with it.

How the command decides, so that it never skips too much:

1. It takes the files changed since `main`, with those not yet committed.
2. It finds the package of each, and follows the `package.json` files to all users of it.
3. The lock file, the root's `package.json` or a change of the test kit means: run everything. Scripts, tools and gates at the root are
   one project of their own, whose tests run with every change of a package they use.
4. It prints what it runs, what it skips and why. A silent skip is a bug (rule 12).
5. It runs through the memory guard like every other test command (rule 22).

The gates are sorted the same way. Formatting runs on what changed; the checks of the port run when the engine, its ledger or its docs
changed.

**The full `npm test` stays**, before a merge into `main` and before a release. The repository has no automatic checks on GitHub, so
this run is the only one that catches a dependency nobody declared.

## The steps

One pull request for each step, and the game works after each. A step has a commit that only moves files and then commits that change
code, so that `git log --follow` and a review stay useful.

### Step 1 — Foundations, no source file moves to another package

1. The new name. The packages are called `@grb/…` today; they become `@gemrb-js/…`, in a commit of its own. 486 files name the old one,
   among them the lock file and gates that look for it. History keeps the old name. So do the browser's stores and settings (`grb-saves`,
   `grb.config.ini` and others): renamed, players would lose their saves and settings.
2. `@gemrb-js/test-kit`: the guard, reporter and limits out of `scripts/`, and one function that gives the folder of a game. The 280 files
   that name `_blobs_` use it.
3. A `package.json` for `apps/game`, and all true dependencies written into every package, those of tests too.
4. A gate for borders. It refuses an import of an undeclared package, a relative path into another package, an arrow that is not in
   the table above, and a circle. Today's violations go on a list that may only shrink.
5. `test:changed`, with tests of its own: one planted change for each row of the table of changes.
6. The Vercel build tried in a copy without the folders that `.vercelignore` names.
   It works: `npm ci` passes over a missing workspace, and the page came out whole.
7. A permanent script that moves a file: `git mv`, then the imports, links, cites and ledger rows that name it. The ledger alone
   names `apps/game` 143 times.

**Done when** `test:changed` gives the right list for each kind of change, and `npm test` counts the same tests as before.

### Step 2 — Screen filters

The smallest cut: about 1,300 lines, two test files, no import from the engine. It proves the mover, the gate and the build before
anything harder.

Filters are something to try out, replace and improve, with no engine near:

- each filter is a file of its own, in a list that says its name and what it needs. A new one is a new file and a line in that list;
- the package takes a canvas or an image, not the game's screen, and does not read the page's settings;
- its demo page shows any picture through each filter, side by side with the original.

**Done when** the tests and the demo page run in a copy of the repository without `packages/engine`.

### Step 3 — Upscalers

About 2,100 lines and the numbers of Real-ESRGAN, with their license file. The build copies the numbers from the package.

**Done when** `packages/upscalers` passes its tests in a copy of the repository without `packages/engine`, and its example enlarges a
picture that has nothing to do with the game.

### Step 4 — Shadow finder

About 700 lines and its numbers. `icon-shadow` is cut in two: the rules go here, the drawing waits for step 5. Training then imports
the package and nothing from `apps/game`, and a finished network is copied into `packages/shadow-finder/networks`.

**Done when** the four commands of the training work, `measure` gives the same marks for the present network, and the example
cleans an icon drawn for it.

### Step 5 — Finer pictures

About 3,300 lines, the largest move out of the page. The first three knots above are untied here.

**Done when** `npm run release:check` shows no difference in its 156 moments, and pictures kept in a browser before are still used: the
names in the store and `PICTURE_VERSIONS` stay as they are.

### Step 6 — SDL

The browser side moves from `platform-web` to `sdl`: `sdl-audio`, `sdl-input`, `sdl-gamepad`, `sdl-video`, `font-face`, and the canvas
helpers from `video.js`. Pixi.js moves with them. `platform-web` keeps files, saves, compression, time and movies, and no longer
needs SDL.

The engine's drivers `plugins/SDLVideo` and `plugins/SDLAudio` stay in the engine: they are ports of GemRB (rule 23).

**Done when** `packages/sdl` imports nothing of ours, the release check shows no difference, and the example draws and takes input
without the engine.

### Step 7 — The web page on top

1. `scenarios` moves out: about 1,700 lines.
2. `host` moves out: first `gui-window`, 960 lines, then the running of the game out of `boot`. This is the hardest cut in the page,
   since `boot` is one function of 1,900 lines. It goes in small parts, each with the release check.
3. The 33 engine test files that reach outside go to their owner: those of the page to `apps/game`, those of scripts to `scripts`, and
   those of the SDL drivers to `integration`. The engine's tests then need the engine, `platform-node` and the test kit.
4. `apps/game` gets folders: `boot/`, `chrome/`, `pictures/` for the wizard and viewer, `saves/`, `debug/`. The build script moves in.

**Done when** the list of violations from step 1 is empty, the gate allows none, and the published site has the same files at the same
addresses.

### Step 8 — The engine's picture check

1. A bare page in `tests/pictures`: engine, SDL, files, `host`. No toolbar, no settings, no enhancement.
2. The scenes, the held clock and dice, and `_release_pictures_` move there. The scenes keep their names.
3. The short set, and its place in `test:changed`.
4. The same scenes can still be run in the real web page with everything switched off. Both must give the same pictures. That proves the
   other half: the enhancements leave the game alone when they are off.

Later, perhaps, without a browser: SDL also draws in Node, by the processor. It would be simpler to run anywhere, but letters of the
Enhanced Editions need something to draw them, and all 156 pictures would need a new approval. That is a trial of its own.

**Done when** all 156 pictures from the bare page equal the approved ones, and `tests/pictures` imports nothing from `apps/game`.

### Step 9 — The gallery

`gallery/` gets the two tools, the scene list, the pictures, the videos and the collages of `docs/media`. It opens the finished web page as
a visitor would, by its address. The links in the README change with it. Its one test moves out of the engine's tests.

It is the best candidate for a repository of its own later: 61 MB of pictures and films that no code needs.

**Done when** `npm run gallery` retakes a scene, and the README shows every picture on GitHub.

### Step 10 — Engine docs

There are two kinds of docs, and only one is a project of its own.

| Kind                                   | Pages                                                                                                                            | Where                             |
| -------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------- | --------------------------------- |
| **The book:** how the engine works     | `mechanics/`, `overview.md`, `reference-sources.md`, the specification plan, and all of `docs/tests`                             | `packages/engine-docs`            |
| **The logbook:** how the port is going | `decisions.md`, found issues, status, file index, archive, `verification/`, `platform-interface.md`, the other plans, the ledger | stays in `docs/engine`            |
| **Docs of a package**                  | Outlines, window art, networks, shadows, the store, filters: some 570 of the 778 lines of `rendering.md`                         | the `docs/` folder of the package |
| **For players**                        | `docs/playing.md`                                                                                                                | stays in `docs`                   |

The logbook stays because 355 generated file headers and most gates of the port point at it, and it belongs to the port, not to the
engine's rules. The gates for links, cites and coverage move with the book.

This is the step with the most paths: 821 links go from the docs into `packages/engine`, and 71 pages cite lines of our own code. The
mover does the work and `npm run check` proves it. It comes after the steps before it, so that each link is rewritten once.

**Done when** links, cites and coverage count the same as before, and a change to a page runs only the tests of the docs.

### Step 11 — Readers of game files

The largest library. It needs only step 1, so it can come forward to any place after it, for example right after the shadow finder. It stands
last because the links of the docs are then rewritten with everything else already in place. The measurement is good news:

- **28 of the 46 plugins are readers that need nothing of the engine's core circle.** With what they do need, they are 95 files
  and 21,700 lines: 34 files of plugins, and 61 of streams, files, logging, palettes and sprites.
- **Two more are one import away:** `TLKImporter` takes three functions from `Interface.js`, and `SPLImporter` one constant from
  `GameData.js`.
- **The readers of creatures, areas, saves and windows stay.** `CREImporter`, `AREImporter`, `GAMImporter`, `CHUImporter` and
  `PROImporter` build living engine objects. The first three are in one circle of 25 files with `Actor`, `Map`, `Game` and `Interface`.
  GemRB is built that way, and to break the circle would break the 1:1 port (rule 11).

The work:

1. Untie `TLKImporter` and `SPLImporter`.
2. Move the files to `packages/formats`, with the same paths below `src/` as in GemRB (`core/Streams/`, `plugins/BIFImporter/`), so that
   every cite and ledger row still finds its counterpart.
3. `@gemrb-js/engine` goes on offering the same names, so the 709 files that import from its index notice nothing.
4. Teach the gates of the port that the mirror of GemRB has two roots.
5. The 46 engine test files that touch nothing but readers move along.
6. A small front door, which does not exist yet: open a game folder, list its files, read one by name and type. The engine's own
   `createGameSources` cannot be it, since it pulls in 194 files of the engine.
7. `game-path`, the one thing the file systems take from the engine besides the path finder's worker, moves here too, and the start of
   that worker goes to the engine's side. Then `formats` with `platform-node` reads a game folder without the engine.

**What the library will not have at first:** creatures, areas and saved games, for the reason above. A plain reader for them, next to the
one that builds living objects, would be a second implementation of the same format. That is a decision for later, when somebody needs it.

It does not make the tests shorter: the engine depends on the readers, so a change there still runs everything. Changes to the engine no
longer run the tests of the readers.

**Done when** the example lists the small free fixture of this repository and reads a resource from it with `packages/engine` taken
away, and the full tests and the release check show no difference.

### Step 12 — The folders at the top

What [the table](#the-folders-at-the-top) leaves for the end: the screenshots of the original games go beside the engine's approved pictures,
whose target they are, and the ledger goes to the docs of the port. `scripts/manifest-io.mjs` is the only code that knows where it is.

**Done when** every folder at the top with an underscore is one git ignores, `git status` shows no game file, and the full tests count the
same.

### Perhaps after that

- **Game tables** (`packages/engine/src/data`, 34,500 lines): imports nothing, so it can go at any time. It changes rarely, so the gain is
  mostly a smaller engine.
- **GUI scripts** (`packages/engine/src/GUIScripts`, 51,000 lines): a folder of its own in GemRB too. Only three engine files import it,
  but it uses the core 961 times. Worth a look once the readers are out.

Not worth it: splitting `core/` itself, a package for the CLI's one file, or one for each platform feature.

## One repository or several

One, for now:

- **A finding changes code and docs in the same commit** (rule 25), and over 1,100 imports of the docs' tests go into the engine. In two
  repositories, each fix would need two commits, two reviews and a published version of the engine in between.
- **The gates compare code, docs, ledger and GemRB side by side.** They need all of them in one checkout.
- **What you ask for does not need it.** Own tests, own docs and clear borders come from packages. Others install a package from npm and
  never see the repository.

The libraries import nothing from the engine. If one of them gets a life of its own, it can leave with its history. The gallery could
leave to make the checkout smaller. The time to decide is then.

## Rules that change

The numbers in `AGENTS.md` stay. Each text changes in the step that needs it.

| Rule                     | Change                                                                                                                   |   Step |
| ------------------------ | ------------------------------------------------------------------------------------------------------------------------ | -----: |
| 8                        | Before a commit: the tests and gates of what changed and its users. Before a merge into `main` and a release: everything |      1 |
| 22                       | The guard is at a new place; it still covers every test run                                                              |      1 |
| 24                       | A commit that only moves files may be larger than 30 files                                                               |      1 |
| 23                       | The browser side of SDL is in `@gemrb-js/sdl`                                                                            |      6 |
| 2                        | The new places of the pictures and videos that may be in git, and a license of its own for code that is not from GemRB   | from 2 |
| 7, 10, 25                | The home of the mechanics pages, and that a package keeps its own docs                                                   |     10 |
| 4                        | The mirror of GemRB has two packages, `formats` and `engine`. A copy of an engine module stays forbidden                 |     11 |
| 4, 23, 27 and the tables | `@gemrb-js/…` in place of `@grb/…`                                                                                       |      1 |
| new                      | Packages import each other only by name and only as in the table above                                                   |      1 |

## What could go wrong

| Risk                                                              | What prevents it                                                                                                         |
| ----------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------ |
| A change breaks a test that was skipped                           | Declared dependencies, the gate for borders, and the full run before each merge                                          |
| A test gets lost in a move                                        | Each step compares the count: 11,872 passed and 277 skipped on 2026-12-26, plus what the step adds                       |
| The game looks different                                          | `npm run release:check` after steps 2 to 8                                                                               |
| Players lose saves, settings, kept pictures or the installed page | The names of the browser's stores and the addresses of the site stay; the build's file list is compared before and after |
| Old history stops making sense                                    | `decisions.md` and the archive keep their words. Only links that would break are changed                                 |
| Other work collides with a move                                   | A step is short and merged before the next begins. No unfinished work on files that are about to move                    |
| Code under MIT or zlib takes in GPL code                          | The gates for borders and headers; the checks in [Licenses](#licenses) before the first change                           |
| Packages grow together again                                      | The gate runs with every commit                                                                                          |

## Decisions for the owner

1. **One repository with packages?** Recommended: yes, as above.
2. **Less testing before a commit?** Rule 8 now asks for everything each time. Recommended: only what a change can break, and everything
   before a merge.
3. **A short picture check with each change of the engine or SDL?** Recommended: yes, about three minutes. The full one before a release.
4. **Does the logbook stay out of the docs project?** Recommended: yes. The book is about the engine, the logbook about our work.
5. **Which license for your own code?** Recommended: MIT, and zlib for `sdl` as SDL itself has, after the checks in [Licenses](#licenses).
6. **When do the readers of game files come?** They need a change of rule 4. Recommended: last. Right after step 4 if you want them for
   another tool soon.

Steps 1 to 4 already give the first two libraries and the short test runs. The plan can stop after any step and leave
nothing half done.
