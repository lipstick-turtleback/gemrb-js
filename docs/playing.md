# Playing locally

[Quick start](../README.md#play-it) · [Compatibility](../README.md#what-works-today) · [Report a problem](../CONTRIBUTING.md#report-a-problem)

## Open an installation

Baldur’s Gate, Baldur’s Gate II and Icewind Dale can be played in their Enhanced Editions, and Icewind Dale II in the original. [What works in each game](../README.md#what-works-today) has the others.

Open [gemrb-js.vercel.app](https://gemrb-js.vercel.app/) in desktop Chrome or Edge. To run your own copy instead, start `npm run dev` from the repository root, keep that terminal open and visit [127.0.0.1:8080](http://127.0.0.1:8080/). Click **Choose game folder**.

Choose the directory where you can see `chitin.key` alongside the game data. If you see only the installer, an application icon or a folder of saves, look for the actual installation. The picker requests read access. When you return, the welcome screen offers **Continue** with the same folder; your browser may ask for permission again.

### Install the app and play offline

1. In desktop Chrome or Edge, open the hosted launcher. For a local installation, run `npm run preview` and open [127.0.0.1:4173](http://127.0.0.1:4173/).
2. Click **Install app** and confirm in the browser. If the launcher shows instructions, use the install icon in the address bar or the install option in the browser menu.
3. Wait for **Ready offline** on the welcome screen before disconnecting or stopping the local server. Launch GemRB.js from your apps and choose your game folder or a game from your list. Folder access may need permission again.

The offline download contains the engine and launcher. Keep your game folder available for movies and music. A game served from an HTTP address still needs its server. The installed app shares saves with the same site in the same browser profile. [Export a backup](#keep-a-save) before clearing site data or removing the app.

When **Update ready** appears on the welcome screen, press **Update now**. If another GemRB.js tab or window is open, save the game there and close it first.

In Chrome and Edge the small arrow in the title bar of the installed app hides that bar, and the app’s own takes its place. For a local installation, run `npm run preview` again to make a new build available.

### The browser refuses the folder

Chrome and Edge do not let any web page read `Program Files` on Windows, or `/Applications` and `~/Library` on a Mac. Steam installs into them by default. Copy the whole game folder to another place, such as a `Games` folder in your home folder, and choose the copy.

### Siege of Dragonspear

Nothing has to be unpacked. If your Baldur’s Gate: Enhanced Edition has the expansion (`dlc/sod-dlc.zip` in its folder), the main menu has a button for it, in the place of the credits, which move down a step. A party that defeats Sarevok goes on into it. Both share one list of saves, and a save knows where it belongs.

### Controls around the game

| Control                                      | When to use it                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            |
| -------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Title page → your games                      | Each game you opened stays in the list. **Continue** starts the last one. The arrow beside a game opens its saves, its finer pictures and its browser copy.                                                                                                                                                                                                                                                                                                                                                                                                                                               |
| Game → another game’s name                   | Change to that game. This closes the running one, so save first.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                          |
| Game → Add another game                      | Choose another installation. This closes the running game.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                |
| Game → Copy to browser                       | When available, copy files into browser storage for later sessions. Movies and music are excluded. Check available disk space first.                                                                                                                                                                                                                                                                                                                                                                                                                                                                      |
| Title page → a game → Play the browser copy  | Start from the copy in the browser, without the folder.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   |
| Load / Save                                  | Open the game’s save slots. They appear once you are playing.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                             |
| Title page → a game → Prepare finer pictures | Enlarge windows, buttons, icons, and the weapons, shields and helmets on your figure once, before you play. You choose which. This helps on a slower computer. It takes about a minute and a half on a fast one and 350 MB of browser storage. Super quality draws icons and equipment more clearly, and takes about three minutes more. You can stop and go on later.                                                                                                                                                                                                                                    |
| Title page → See your finer pictures         | Look through all enlarged pictures this browser keeps, search them by name, or delete them. The button is there once there are some; **Settings → See your finer pictures** always is.                                                                                                                                                                                                                                                                                                                                                                                                                    |
| Settings                                     | Change zoom, filter, sharp text and lines, music or effects volume. Zoom and sound appear once a game is open. **Sharp text and lines** gives crisper letters, circles and outlines on Retina and other high-resolution screens. **Finer windows, icons and paperdolls** redraws frames, buttons, portraits, items, spells and the figure in the inventory at twice the size. Both are on at first and work at once. **GUI tweaks** opens the outlines and the film grain, which are on at first, and the foot circles, which are off. **Debug tools** shows the **Debug** button. Press Escape to close. |
| Full screen                                  | Fill the screen with the game. In Chrome and Edge, Escape still closes game windows; hold it to leave. In other browsers Escape leaves at once.                                                                                                                                                                                                                                                                                                                                                                                                                                                           |
| Debug                                        | Off at first: turn on **Settings → Debug tools** to get the button. Opens a drawer beside the picture: **World** (scenes and save files), **Overlays**, **Lab** and a live **Log**. The backtick key toggles it.                                                                                                                                                                                                                                                                                                                                                                                          |

Some buttons collapse to icons on smaller screens. Hover over an icon for its label. Watch the status line for loading progress and errors.

## Keep a save

Use **Save** and choose an empty row for a new slot. Selecting an existing row lets you overwrite or delete it. Use **Load** to restore a slot, or load a game from the main menu. Scripted and travel saves can appear as **Auto-Save**.

The default quicksave key is **Q**. A game’s `keymap.ini` can change it. Add `?multipleQuickSaves=1` to the launch URL to retain older quicksaves.

Browser saves are stored locally, apart for each game: **Saves** in the list on the welcome screen shows them without starting the game. Return with the same browser profile and site address, including the port. Clearing site data can remove saves and copied game files. A browser copy of the game is not a backup of your progress. Each game has its own saves and copied files, also when two game folders have the same name.

To keep a separate file, turn on **Settings → Debug tools**, then open **Debug → World → Save file → Export** during play. Use **Load file…** to import an exported ZIP as a slot. Keep the ZIP private. See [save transfer](engine/verification/debug-save-transfer.md) for what it contains and how duplicate slots are handled.

## Troubleshooting

| Symptom                               | What to check                                                                                                                                                           |
| ------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| This browser can’t open game folders  | Use desktop Chrome or Edge, or use the local mount below.                                                                                                               |
| The game cannot find its resources    | Select the directory containing `chitin.key`. Keep the original subdirectories and language files in place.                                                             |
| The wrong game or area opens          | Return to the [base URL](http://127.0.0.1:8080/) without query parameters and use **Choose game folder**.                                                               |
| An earlier save is missing            | Check the installation, browser profile and site address before creating a new slot.                                                                                    |
| The launcher loads but the game stops | Copy the status message and the first relevant console error. Check [known diagnostics](engine/verification/known-issues.md) and [open issues](engine/found-issues.md). |

## Developer tools

### Mount a local game

If the browser cannot select folders, stop the server with Ctrl+C and restart it with an explicit installation path.

```sh
GRB_DEV_GAME="/absolute/path/to/your/game" npm run dev
```

Open [the mounted game](http://127.0.0.1:8080/?game=/game). The server binds to `127.0.0.1` and serves the selected directory read-only under `/game/` over local HTTP. Point it only at the installation. Keep the server local and stop it when finished. The standard folder picker reads files through the browser instead.

### Choose a startup mode

These examples assume a mounted game. Save first because changing areas or startup modes can reload the page.

| Query string                             | Effect                                                                                                             |
| ---------------------------------------- | ------------------------------------------------------------------------------------------------------------------ |
| `?game=/game&scenario=slums`             | Start from a prepared party and place, as a real save. See [debug saves](engine/verification/debug-saves.md).      |
| `?game=/game&debug=1&area=AR0602`        | Preview an area with a debug party. The number is one of BG2. See [test areas](engine/verification/test-zones.md). |
| `?game=/game&hero=random`                | Start a new campaign of BG2 or BG1:EE with a random hero.                                                          |
| `?game=/game&hero=random&campaign=sod`   | Start Siege of Dragonspear, when BG1:EE has it. The main menu has a button for it too.                             |
| `?game=/game&frame=1024x768`             | Draw the game at another size, 1024×768 or more. The usual one is 1366×768.                                        |
| `?game=/game&chargen=0`                  | Enter with the provisional party for diagnostics.                                                                  |
| `?game=/game&save=save/<slot-directory>` | Open a native BG2 save relative to the mounted root. Replace the placeholder with the slot folder name.            |
| `?game=/game&debugGeometry=1`            | Show GUI geometry. Use `0` to disable it.                                                                          |

For a native BG2 save, the slot contains `baldur.gam` and `baldur.sav`, plus `worldmap.wmp` for classic BG2. With the folder picker, use `?save=save/<slot-directory>` before selecting the installation.

### Isolated rendering harnesses

With BG2 mounted, open [the character record window](http://127.0.0.1:8080/harness/chu.html?game=/game&pack=GUIREC&window=2) to render a single CHU window. The page lists control IDs and accepts a JSON object keyed by ID.

```json
{
  "0x10000002": { "text": "Strength", "font": "NORMAL" },
  "0x1000002f": { "text": "18/50" },
  "45": { "text": "Saving throws\\nSpell: 13" }
}
```

Fixtures support `visible`, `disabled` and numeric button `state`. Use `bam` with `cycle` and `frame` for a still, `animation` with `cycle` for a moving BAM, and `item` or `spell` for a resource icon. For selectable dialogue, try GUIW10 window 12 with `{"1":{"text":"Test line","options":["Continue","Leave"]}}`. The [dialogue harness](http://127.0.0.1:8080/harness/dialog.html?game=/game) follows DLG links without running their actions.
