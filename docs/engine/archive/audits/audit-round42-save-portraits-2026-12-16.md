# SL39-F4, re-measured: the saved portraits are a headless artifact (round 42)

[Open findings](../../found-issues.md) · [verification history](../../found-issues-archive.md) · [save files](../../mechanics/persistence/save-files.md) · [decisions](../../decisions.md) 2026-12-16

The round-39 save/load lane recorded **F4 (P4)**: "saved slots contain no `PORTRTn.bmp`, so a
reloaded game has no load-screen portraits — a real 2-PC party slot holds only
`BALDUR.bmp`/`.gam`/`.sav`, and `copyPortrait(true)` answers null for both members"
([audit](audit-round39-saveload-field-completeness-2026-12-16.md)). This round re-measured that
claim against the same retail install. **It does not hold**: the portrait write works, and the null
was the absence of a video driver in the headless probe.

## The mechanism

`SaveGameIterator::DoSaveGame` writes one `PORTRT<i>` per non-exportable PC from
`Actor::CopyPortrait(true)` (`SaveGameIterator.cpp:428–442`), i.e.
`gamedata->GetResourceHolder<ImageMgr>(SmallPortrait)->GetSprite2D()` (`Actor.cpp:6478–6485`). The
port's chain is the same — `Actor.copyPortrait` (`Actor.js:5948`) → `gameData.services.getImageMgr` →
`cache.peekImageMgr` → `new BMPImporter(...).getSprite2D()` — and that last call is gated on a video
driver:

```js
// packages/engine/src/plugins/BMPImporter/BMPImporter.js:245–267
const video = this.services.videoDriver ?? VideoDriver;
...
return video?.createSprite(r, d.indices.slice(), fmt) ?? null;
```

`VideoDriver` (`core/Video/Video.js:121`) is the engine-wide live binding, installed only by
`Interface::InitVideo` (`Interface.cpp:1086` → `initVideo`, `Interface.js:840–864`) when the boot has
a `video` proxy. A headless `bootEngine` without one logs "No Video Driver Available (headless
harness)" and leaves the binding null, so `getSprite2D()` answers null for **every** image — the
portraits are not special. The round-39 probe booted headless, so its `copyPortrait(true) === null`
was a harness fact, not an engine defect.

## The measurement (`grb-tmp/probe-portrait*.mjs`)

Retail BG2:EE install, one PC (`SmallPortrait = NIMOENS`), `eng.saveGame("P1")`:

| boot                                        | `copyPortrait(true)` | slot contents                                            |
| ------------------------------------------- | -------------------- | -------------------------------------------------------- |
| headless (no `video` hook)                  | `null`               | `BALDUR.bmp:0`, `BALDUR.gam:66 852`, `BALDUR.sav:19 217` |
| `setVideoDriver(new Video({createSprite}))` | a sprite             | the above plus **`PORTRT0.bmp:13 830`**                  |

`NIMOENS.bmp` is a 13 832-byte 8-bit BMP in the install (`scheduler.getBytesSync("NIMOENS", bmp)`),
and the written `PORTRT0.bmp` is the same portrait re-encoded — the writer and the reader agree.

Two further observations from the same probe, both **not** defects:

- **`BALDUR.bmp:0`** is the caller's business. `SaveGameIterator.cpp:444–447` writes whatever
  `preview` sprite `GemRB.SaveGame(…, preview)` handed over; upstream writes an empty file for a null
  one too. The GUI supplies it through `gamePreview` (`boot.js` → `WindowManager.getScreenshotPreview`,
  `WindowManager.cpp:756–762`), so an in-game save has a preview; a bare `eng.saveGame()` in a test
  or a host does not.
- **`SmallPortrait === "None"`** for a freshly created PC: the port's guard was
  `portrait === "none"` (`Actor.js:5950`), so it never fired on the shipped spelling. Real but inert
  (there is no fallback image in the port); fixed in this round with `resRefEquals`, which is how the
  rest of the port compares resrefs (`Actor.js:2301`, `ie_types.js:196–202`), and pinned.

## Disposition

**F4 → disproven.** The row moves to the verification history with this reason. What the round-39
lane _could_ have caught is the harness rule below, and it is now written on the save-files page:

> A save-path test that expects portraits (or any sprite) must install a `Video` stub with
> `createSprite`, exactly as the browser host's `initVideo` installs the real one; without it the
> image importers return `null` by design and the assertion measures the harness.

Pinned by [`r2136-round42-save-portraits-pins.test.js`](../../../../packages/engine/test/r2136-round42-save-portraits-pins.test.js):
with the stub, `PORTRT0.bmp` exists with the portrait's own size and the slot's `SaveGame` entry
reports it; without the stub, no file appears and `copyPortrait` answers null — both halves of the
mechanism, so the next reader cannot re-open the row by booting headless.

**Not measured:** rendered portraits in a browser window (the pin stops at the sprite the slot
reader returns), and the load window's picture layout.
