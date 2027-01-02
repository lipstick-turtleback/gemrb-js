# How the finer pictures work

The engine decides what is drawn, where and when. This package only replaces some of the pictures on their way to the screen, and adds what lies under them. Nothing here is in GemRB.

## Window art

The page switch controls both window and icon enlargement during play. Closing the session restores the window,
button, cursor, shape and creature drawing methods in reverse installation order.

With **Finer windows, icons and paperdolls** on (Settings, on at first; owner request 2026-12-24; not in GemRB; `?fineart=0`) the art of the
windows is drawn at twice its size: backgrounds, buttons, item and spell icons, portraits, the area map and the cursor, also the gray one
over a disabled button (`WindowManager.cpp:522–524`).

- `packages/finer-pictures/src/drawing/window-art.js` wraps `Video::BlitSprite` (`Video.cpp:178–202`), which draws all of these and nothing of
  the world. A sprite is replaced by an enlarged twin of the same place and size, so layout, clicks and clipping stay the
  engine's. Letters go another way and have a switch of their own.
- The original is drawn at once. Its twin follows, and the windows are then drawn again. A window's art arrives 0.4 to 0.7
  seconds after it is first opened. Opened again, it is there at once: twins are found by what the picture shows, since a
  window reads its art anew each time.
- The network is the largest of Anime4K, from [`@gemrb-js/upscalers`](../../upscalers/README.md). One copy of it serves windows, icons and creatures (owner's idea,
  2026-12-25). It does one layer of a whole window for each drawn picture, so the game does not stop.
- Window art shares the picture budget. Pictures over 1.2 million pixels, such as the map of the world, stay as they are.
- Without a graphics card for it the art stays as it is, and the log says so once.
- A picture that was shrunk to fit its slot, as most item icons are (64 pixels to 47), gets its twin from the whole original
  (`fitting`). So the detail that the slot had no room for comes back: belt holes, rivets, buckles.
- The shaders are prepared while the game runs, and pictures stand in line until they are there.

[Which networks were compared, and how close they come](../../upscalers/docs/how-it-works.md#measured) is in the package. On windows the largest of Anime4K was the best of seven.
CNN L was used at first, as UL is four times the work. In a [thread of its own](#a-thread-of-its-own) that no longer costs the game
anything: the longest frames stayed as they were, and a new inventory is complete after 0.7 seconds instead of 0.5.

### Icons

The same switch draws item and spell icons at twice their size, with the same network (owner request 2026-12-25; not in GemRB).

- An icon is the picture on a button of at most 80 by 80 pixels (`Button::SetPicture`, `Button.cpp:598–614`, and
  `StackPicture`, `:631–645`): inventory, shops, containers, spell books, quick slots, and the cursor that carries an item.
  Portraits and the drawn symbols of the action bar are not.
- So is the figure of the inventory and the color pages, with its armor, weapon, shield and helmet, and the large picture of an item, on a
  button of any size (owner request 2026-12-25). In BG2:EE these are BAMs; its 196 PLT files are empty.
- The body and each thing worn come as an upper and a lower half (`CharAnimations.cpp:3110–3137`). They are enlarged as one picture:
  one by one, they left a step in the shading where they meet, across a shield for example.
- It is fast enough to do while playing (Apple M4): one icon is there with the next drawn picture, forty new ones within five or six
  (85 to 100 ms). All of it happens in [a thread of its own](#a-thread-of-its-own).

### Smooth edges

A picture with a palette is there or not at each pixel, and the networks kept the steps of that (owner's finding, 2026-12-25). So the shape of icons, weapons, shields and helmets no longer
goes through a network. [`smooth-edge.js`](../../upscalers/docs/how-it-works.md#smooth-edges) draws it as a smooth line, which also takes half of the network's work away.

- The dark line and the soft shadow follow the new shape by themselves.
- Pictures that have soft edges of their own keep them, and go through the network with their opacity. So do windows and buttons, whose corners have to meet.
- `npm run networks:compare -- --steps` shows both networks with and without it.

### Super quality

The wizard of [prepared pictures](#prepared-before-the-game) offers two qualities for icons, weapons, shields and helmets (owner request 2026-12-25). **Fast** is the network that also works while playing. **Super** is Real-ESRGAN
`general-x4v3` (`packages/upscalers/src/real-esrgan.js`). Windows have Fast only, since Super smooths their leather and stone away.

- The page fetches its numbers (2.4 MB) from its own place, and only when Super is chosen. They are in the package, with their license.
- **Four times is made smaller to twice**, since that is what the game draws. An icon for several sizes of slots goes through the network once.
- **One of the two is kept** for each picture. Making the other one takes the first off the disk. The game shows the one that is there, and makes what is missing with Fast.
- On an Apple M4 all icons and equipment, 7,238 pictures, took 2 minutes 50 seconds and 109 MB, and the dialog never waited 100 ms. In the inventory and the spell books only what has the wearer's colors is then made.
- If the network cannot run, the wizard says that Fast works without it, and the log says why.

### Stronger networks, compared

Three stronger networks were tried for a "super quality" (owner request 2026-12-25; `npm run networks:compare`). [The numbers](../../upscalers/docs/how-it-works.md#measured) are in the package.
On windows the fast one is the best by eye too. On icons Real-ESRGAN's `general-x4v3` is clearer, so it became the [super quality](#super-quality). The other two are not a part of the game.

Without `--models` the tool compares the game's own two, and `SW1H01@L` stands for what a figure holds.

## Soft shadows

The shadows of items and of the figure in the inventory are a part of their pictures, with stepped edges. **Finer windows, icons and
paperdolls** draws them soft (owner's idea, 2026-12-25; not in GemRB; `packages/finer-pictures/src/drawing/icon-shadow.js`):

1. The shadow is found and cut out once, and the clean picture is kept.
2. The clean picture is enlarged by the network and kept, in memory and [in the browser](#kept-between-visits).
3. The shadow is blurred over 2 to 3 pixels at twice the size, kept as a picture of its own, and drawn under the thing.

Three ways find it, by the kind of picture:

- **The figure's** shadow is half transparent, by its place in the palette (`Palette.cpp:78–83`).
- **An icon's** shadow, up to 72 pixels wide and high, is found by [a small network of our own](#the-shadow-finder).
- **Larger pictures**, and all of them where the network cannot run, go by [rules](../../shadow-finder/docs/how-it-works.md#the-rules).

Also:

- The drawings of item pages in the enhanced edition's own art have none. They have all colors and soft edges, and their ink is black and half transparent, so 481 of 884 lost some of it (INKSHADOW-1). Only pictures
  with a palette are searched.
- Beside the thing the shadow stays as dark as it was: the blur does not count the pixels under the thing. It gets three pixels more room on each side.
- The dark line of an icon goes around the clean picture.
- A bag full of new things is spread over a few drawn pictures. Until its enlarged picture is there, an item shows as the game drew it, with its own shadow: cut at its own size it would have a hard edge (the owner's concern,
  2026-12-26). The enlarged one has a [smooth edge](#smooth-edges) there too, drawn through the pixels and not around them.

## The shadow finder

The rules cannot tell a black thing from its black shadow: they cut handles off halberds and tore dark cloaks (SHADOWCUT-1). So a network finds the shadow of an icon (owner request 2026-12-26).
Network and rules are the package [`@gemrb-js/shadow-finder`](../../shadow-finder/README.md); [how it works](../../shadow-finder/docs/how-it-works.md) is there, with how often it is right.

- It works in the worker, about 17 ms for an icon, once in a visit. Until it answers the icon shows as it is. The page checks the answer (`plausible`) and remembers it.
- [The training](../../shadow-finder-training/README.md) is a package of its own. Anyone with the game can train further.
- `npm run icons:shadows -- --finder packages/shadow-finder/networks/shadow-finder.bin` draws every icon with and without its shadow, and `npm --prefix packages/shadow-finder-training run compare` what a new network changes. Look at both after any change.

## Outlines and glow

Outlines and a glow (owner request; not in GemRB). `apps/game/index.html` says how each switch starts; a
switch the player has touched keeps the player's choice:

- **Outlines** (Settings › GUI tweaks, on at first) draws a thin dark line along the edge of every creature, the dead included,
  over the seam between the drawn frame and the ground.
- **The glow** shows while Tab is held: a soft light around the living, green for friends, grey for neutrals, red for
  enemies. A party member who is not selected glows less, as `DrawCircle` dims that circle (`Selectable.cpp:48`). It comes with
  the outlines of doors and containers and the names over heads that the engine shows for that key
  (`GameControl.tabReveal`, [Tab](../../engine-docs/mechanics/interface/interaction.md)). It had a switch until 2026-12-25.
- **Foot circles** (Settings › GUI tweaks, off at first) shows or hides the circles on the ground. The mark on whoever is
  attacked, cast at or talked to is not a foot circle and stays.

`packages/finer-pictures/src/drawing/creature-edges.js` wraps `Actor.drawActorSprite` and `Actor.drawCircle`, and names a `COPY_STYLE`
for the drawing layer (`packages/sdl/src/render/webgl.js`). The engine and its SDL driver are unchanged.
Everything else on the screen is drawn as before.

A switch **Soft edges** smoothed the rims of creatures in the shader until 2026-12-25. The owner dropped it: the outline
covers the seam.

Paperdolls and icons always have a line; the switch is for the animated frames in the world (owner decision, 2026-12-25):

- **The figure** in the inventory and on the color pages has one around all it wears, but not around its shadow, made once for each
  set of clothes (`packages/finer-pictures/src/drawing/button-outline.js`).
- **Items and spells** in their slots have one _under_ the icon (`packages/finer-pictures/src/drawing/icon-line.js`, drawn by `window-art.js`). Over it, as on creatures, it
  made the shaft of a halberd visibly thinner. It follows the soft edge of the enlarged icon between the pixels: dark for one pixel of the game, then fading out over
  the next, 85% black. So it also covers the steps that an old [shadow](#soft-shadows) leaves beside thin things. Icons of at most 32 pixels, as spells are, have a thinner one.
  It belongs to the enlarged twin and goes when that goes; until the twin is there, the line follows the icon's own pixels.
- **Which icons have a line** (owner request, ICONRULE-1). The question is whether the picture is a thing that lies in a slot, or a part of the panel with edges of its own:

  | Kind                                                                             | BG1:EE, BG2:EE, IWD:EE | Icewind Dale II                       |
  | -------------------------------------------------------------------------------- | ---------------------- | ------------------------------------- |
  | Items and weapons, ammunition, what an item can do                               | line                   | line                                  |
  | Spells and abilities                                                             | thin line              | thin line                             |
  | Signs of empty slots (`STON…`): weapon, shield, bag, spell, song, ability, armor | line                   | none: a relief in the stone           |
  | Formations (`FORM…`), dots of feats (`GUIPFC`)                                   | line                   | none: a relief in the stone           |
  | Health bars (`GUIHITPT`), patches of color (`COLGRAD`), the clock (`CDIAL`)      | line                   | none: they fill a place made for them |
  | Pictures on buttons (the action bar's own), anything larger than 80 pixels       | none                   | none                                  |

  A new kind has a line until a game says otherwise. The sets are in `packages/game-profiles/src/icon-outlines.js`, and the
  [profile](../../engine-docs/mechanics/runtime/per-game-corrections.md) of a game lists its own (`plainIcons`). The engine marks the pictures (`plain`), and the drawing here knows neither games nor names.

- It hardly shows on the nearly black slots, and clearly on the parchment of the spell books.
- `?iconlines=0` leaves both out, for pictures of the plain game (`npm run release:check`).

Creatures are drawn from their original frames. Until 2026-12-25 a switch **Finer creatures** drew them at twice the size. The owner dropped it: far
more frames than all other art, too much memory for what it gives. The two browser databases it left are deleted (`forgetOldStores`).

The glow is a picture, not a shader:

- All parts of a creature are stamped into one mask, which is blurred three times (close to a Gaussian blur of
  2.4 pixels) and drawn under the creature. So body, weapon and helmet share one light that fades to nothing
  six pixels out. The shadow, a part of the same frame, gives none.
  It is known by its palette entry 1 (`Palette.cpp:78–83`), not by being transparent: the engine makes it so only
  while it draws, and the glow comes first.
- Behind the creature there is no light but for a rim of two pixels, where the soft edge needs it. Light under the
  whole body showed wherever the body is half transparent: behind a wall, on a ghost, and between a dragon's pieces.
- It goes through the engine's own sprite call. Walls and fog hide it, and it fades with its creature.
- Glows use four bytes per pixel in the shared picture cache. Making them may take 5 ms of each drawn picture (`packages/finer-pictures/src/drawing/frame-budget.js`), and those of the
  next two animation frames only the first half of that.
- `COPY_STYLE.SMOOTH` enlarges it without steps.

The outline is a picture too, made at twice the size by the graphics card at the moment it is first shown (`packages/finer-pictures/src/drawing/outline-card.js`):

- It goes around the same mask as the glow, so there is one line around body, weapon and helmet and none between them.
- The mask is enlarged by the xBR rules (Hyllian, 2011), which turn its steps into slopes: where the pixels around a corner form a slope, the
  corner is cut. The line follows the distance to that slope, not the pixels: one game pixel wide in all, its middle a quarter pixel outside, fading on both
  sides, 80% black at its darkest.
- Four small passes do it: double, find the edge, measure the distance, draw. The last one writes straight into the finished texture; copying the line there
  took ten times as long as all four. A line of 80×100 pixels takes the game 0.005 ms and the card 0.08 ms (Apple M4). The same in a worker took 0.5 ms and
  came one or two drawn pictures late, and needed a queue, a look at the coming frames and 32 MB in the browser. All of that is gone.
- `packages/finer-pictures/src/drawing/outline.js` holds the same rules in plain code, for the other renderers and for the tiles of the [preparation](#prepared-before-the-game). On 60 random
  shapes the two differ by at most 1 of 255.
- The last 64 MB of lines are kept, about 400 of a fighter, apart from the other pictures: a walk repeats its frames.
- It is drawn over the creature, so it covers the uneven rim. Walls, fog and fading work as for the glow.
- With one real pixel for each of the game's the same line is averaged down to the game's pixels and looks softer.
- This is a host addition around `Actor::DrawActorSprite` (`Actor.cpp:8368–8392`) and `Button::DrawSelf`
  (`Button.cpp:149–182`, `:199–225`). GemRB still determines the frame, position, flags and order.

All of these are drawn before the picture is enlarged and before FSR. Near walls the driver draws a creature into an
empty scratch picture first. Blending there would darken a half transparent rim twice, so the first styled copy
into a cleared area replaces instead of blending.

That scratch picture is one texture for everything drawn behind a mask, and its transparency is set for every sprite. Port
deviation (rule 25; MASKALPHA-1): `SDL20Video.cpp:420–429` sets it for half-transparent sprites only and never takes it
back, so after one of them all creatures behind walls were as transparent.

Only the WebGL renderer has the styles. The others log that once and draw as usual.
The [4K measurements](../../../docs/engine/archive/audits/audit-outlines-2026-12-25.md) are of the worker before it (OUTLINECPU-1).

## Fine circles and outlines

With **Sharp text and lines** on (owner request; not in GemRB), `packages/finer-pictures/src/drawing/fine-shapes.js` draws these as smooth
lines at the real density:

- foot circles and the dots of the area map (`DrawEllipse`),
- the marks on whoever is attacked, cast at or talked to (`DrawTargetReticle`, `GameControl.cpp:317-395`),
- the outline and the filling of doors, chests, items on the ground, traps and exits (`DrawPolygon`,
  `Highlightable.cpp:26-44`).

The engine still decides what is drawn, where, when, in which color and in what order. Only the filling of
pixels is replaced, at the two driver calls `DrawEllipseImp` (`SDLVideo.cpp:392-396`) and `DrawPolygonImp`
(`SDL20Video.cpp:702-731`). The ported driver is unchanged, and without the switch it draws everything itself.

- A line is solid for half a game pixel and fades out over half a pixel on each side. That is as much color as the
  driver's line of one pixel, so nothing looks bolder or fainter.
- Lines run through the middle of the pixels the driver would fill (`Geometry.cpp:202` keeps them inside the box).
- The four pieces of a target mark keep the engine's own corner points, so they open and close as before.
- The filling is cut in rows of half a pixel. Its rim lies under the outline.
- A polygon's triangles are made once and go with the polygon.
- Ellipses under 4 pixels stay the driver's.

## A thread of its own

Window art and icons are enlarged in one worker (`packages/finer-pictures/src/making/scale-worker.js`), with everything around the network:
the ground under a figure, joining colors and opacity, and what is [kept in the browser](#kept-between-visits).

- Reading a finished picture back is the reason (TWINWAIT-1). It asks the browser's graphics process, which first does all that is
  queued there, the game's own frame included. That held up the game for 7 to 16 ms even when the picture was long ready.
- The page (`scale-client.js`) sends the pixels and asks the answer for a picture each time it draws; until then it shows the
  original. The worker (`scale-host.js`) looks every 4 ms at what is ready.
- Without a worker windows and icons stay as they are. The log says why.
- Longest frame when a window is opened for the first time (Apple M4, 2732×1608): inventory 165 to 77 ms, spell book 149 to 28 ms.
  In 40 seconds of the red dragon's fight, frames over 8 ms went from nine to one, and over 16 ms from three to none.

## Kept between visits

The browser keeps enlarged pictures between visits (`packages/finer-pictures/src/making/twin-store.js`, owner request 2026-12-25).
Window art has up to 256 MB, and icons with what figures wear 192 MB, each in its own database (`grb-twins-…`).

- **Games share the store.** A picture that two games have is kept once, and `games` beside it lists who has used it. The page names the game with
  the option `game` of `installFinerPictures`; without it nothing is noted.
- A picture is found by its size, a name of 128 bits for what it shows, and the way it is made. When the way changes, `PICTURE_VERSIONS`
  in `twin-store.js` gets a higher number, and older pictures are deleted when the game or the wizard next opens.
- They are packed without loss. First a guess from the neighbouring pixels is taken away, and each colour lies by itself
  (`packages/finer-pictures/src/making/pixel-planes.js`, the predictor of JPEG-LS): on eight large windows that saved 39% over packing alone, 18.8 MB in place of 30.6 MB.
  Opening a frame of 200×200 takes 1 ms longer, in the worker. Pictures kept in the old way still open.
- Up to 16 pictures are packed side by side and written in one go, so 8,600 pictures take about 540 writes. Each stays a record of its own: 2,048 records took 253 ms one by one and
  148 ms by 16, and as packs of 16 no less (140 ms); but 60 icons out of packs took 8 to 10 ms to read, and 2 ms as single records.
- Each has the name of its file, the name of the thing in the game, and its kind, for [the viewer](#seeing-the-kept-pictures). One made while playing gets them when it is prepared.
- The pictures not used for longest go first. The day of the last use counts, so that looking does not write each time.
- At most 200 pictures wait to be written. Any more are made again next time.
- When the browser refuses, the log says so once and everything is made anew on each visit.

## Prepared before the game

The title page's "Prepare finer pictures first" enlarges what is used often before the game begins (`packages/finer-pictures/src/preparing/prepare-pictures.js`,
owner request 2026-12-25). It opens the game's files, but not the game. A wizard (`prepare-wizard.jsx`) goes through three pages (redrawn 2026-12-26, owner request):

1. The player chooses the kinds and the quality. Each kind shows how much of it is there, and four samples of that.
2. It shows how far each kind is and the time that is left. One picture is large, with the game's own on one side of a line that can be moved
   (`Compare` in `dialog-parts.jsx`, from `beforeOf`); the six before it stand below. The large one changes every 3 seconds at most, and is never a speck of less than 24 pixels.
3. It offers the game and the kept pictures.

- **Windows and buttons:** the backgrounds and buttons that the CHU files name, and what only the scripts name: the side buttons (`GUI…`), the boxes of numbers in the inventory, the page of keys, the sizes of the message window, the parts of the clock and the cursors. Left out are the pictures between
  chapters, which show once each, and windows that do not open here.
- **Item and spell icons:** in both sizes of slots, 47 and 37 pixels, the large ones of descriptions, empty slots and formations.
- **Weapons, shields and helmets** on the figure of the inventory (`prepare-figures.js`), in all sizes and for both hands. An item colors the parts it names (opcode 7, `Actor.cpp:8123–8158`) and leaves the others to
  its wearer. So each is made up for two wearers in different colors, and prepared if it looks the same on both: 380 items are, and 439 show a color of the wearer.
- **Left out:** those 439, bodies, armor, people and monsters. Their colors belong to each character, so there is no full set. The figure's are made when first seen.

Each picture gets the very name the game asks for later, because both take it from `requestFor` in `fine-frames.js`. Nothing is made twice, so it may be stopped and gone on
with at any time. The worker writes a picture before it answers, so none is lost to the limit of 200 waiting ones, and only about 1.6 million pixels are under way at once.
Up to four more workers look for [the shadows of icons](#the-shadow-finder) meanwhile, on up to 32 pictures ahead, and end with it.

The bars and the time that is left count what things cost and not how many they are (`COST`): the background of a window takes 420 ms, an item 9 or, in Super, 44, and a spell 1 or 2.

On an Apple M4 all pictures take 82 seconds in Fast. In Super the icons and equipment alone take 163. Together they are about 330 MB. The inventory, record, both spell books, journal, map and options then open in Full HD without one new window, button or icon; only portraits, bodies and what shows
colors of its wearer are made (`npm run probe -- made full-packs`).

## Seeing the kept pictures

"See your finer pictures" on the title page, and the wizard's last page, open a viewer (`picture-viewer.jsx`, `picture-shelf.js`; owner request 2026-12-25) for all that the browser keeps, also what was made while playing. Settings has the same button, also during a game. It finds a
picture by the name of its thing or file, or by kind. An item comes in several sizes and turns: they share one tile (`bundles`), which tells how many there are. A chosen one stands large beside the shelf, with its file, size, quality and its other sizes.
A picture made while playing has no name, so its size stands there. A picture is read when its tile comes into view, and 120 tiles are added at a time. "Delete all…" asks once more, then empties
both databases.

**On parchment** (owner request 2026-12-26). Both dialogs lay the pictures on the brown that is behind the figure in the game's inventory (`--parchment` in `apps/game/styles/base.css`; measured there: `#806848`, lighter in the middle, `#5a4832` at the edge).
The slots of the inventory themselves are nearly black (`#0e0b07`), which hides dark metal and the soft shadows.

Both dialogs are made with Preact, as the first parts of the page outside of the game. The engine knows nothing of them.

## Rendering statistics

Ready pictures share **512 MB** by default (owner decision, 2026-12-25). In Debug → Overlays, switching **512 MB picture cache** off
halves that limit for computers with little memory. The setting persists and trims immediately. The least recently used picture goes first across
glows, window art and icons. A picture and its enlarged twin cost 20 bytes per game pixel together. An icon
costs 50, with its line. Disk caches are separate.

**The twin lives on the graphics card alone (TWINCOPY-1).** Four of the 20 bytes are the picture in the page's memory, and
16 are its twin. Once the texture has the twin, the page lets go of its copy (`once` of `setDensePixels`), so each picture
costs what the limit counts. Before 2026-12-25 the copy stayed and the texture was not counted: a full cache of 512 MB
took about 920 MB. After 25 seconds of the fights with the red dragon and at Saradush the copies held 37 and 51 MB, and
hold 1 MB now. A twin that waits for its first draw still has its copy. Switching the finer pictures off and on makes
nothing again: the textures keep their twins, and are not drawn while the switches are off.

Enable **Debug tools** in Settings, then **Debug → Overlays → Rendering stats**. The switch is saved locally
and works independently of **Frame rate counter**. Both share the same corner. While enabled, the overlay updates once
per second. An amber first line means at least one start-to-start interval exceeded 1.5 times the frame budget
(25 ms at 60 fps).

- The worst interval splits into time in the game and time until the next accepted frame. Its breakdown is for that
  same interval. Update includes host work before drawing, world includes scaling, UI includes presentation and post
  measures filter submission. Time between frames can include normal pacing, other tasks and graphics waits.
  This measurement cannot identify a GPU stall on its own.
- The enlarger's row shows outstanding jobs and completions per second. It and the row of outlines show ready pictures and their size, the
  hit percentage and evictions per second. A growing queue with few completions means pictures are arriving slowly.
  Frequent evictions with falling hit rates suggest the active set no longer fits. A finished enlargement waiting
  for the main thread's frame budget is shown separately. Rates start with the second sample.
- The memory row gives total ready picture bytes, the browser's JS heap estimate where available, and pictures
  already stored on disk. The console lists disk limits by store.

After the game opens, run `await __grbRenderStats()` in the developer console. Pass `false` to get the same
snapshot without printing the tables. The command starts no workers and retains no history.

- **RAM** counts ready pictures in decimal MB (bytes in the returned rows), with their twins on the graphics card. It
  excludes pending work and the textures of everything else. The heap estimate, where available, comes from the browser and can overlap those totals.
  Hits and misses count visible lookups, including misses while waiting. Work ahead can evict an older picture.
- **Workers** shows jobs submitted, completed, failed and still outstanding, peak outstanding jobs, and mean round
  trip since launch. This includes queue time, storage and delivery. It does not measure CPU utilization.
- **Disk** lists the compressed payload and limit, entries, successful reads, evictions and pending writes for each
  store opened by the workers. Storage metadata is excluded.
