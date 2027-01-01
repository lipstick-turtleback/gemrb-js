# MOS and BAM resources backed by PVRZ

[Format fixtures](../../test/resources/bitmap-resources.test.js) · [BAM layout](../../test/resources/bitmap-resources.bam-layout.test.js) · [BG2:EE census](../../test/resources/bitmap-resources.bg2ee.test.js) · [Specification](../index.md) · [Window drawing](../interface/window-drawing.md)

GemRB opens a CHU window's background through its MOS image resource when the
window's background flag is set
(`plugins/CHUImporter/CHUImporter.cpp:404–420`).

- MOS V1 stores 64×64 palette blocks with narrower or shorter blocks at the
  right and bottom edges. Each block has a 256-color palette and an offset to
  its indexed pixels. A palette entry is B, G, R, unused: the importer copies the bytes as they
  are and then names the third one red (`red_mask` 0x00ff0000, `MOSImporter.cpp:158–172`). Pure green is the color key. The palette's fourth byte
  supplies no alpha to the sprite. MOSCV1 wraps the MOS stream in zlib after
  the signature and a length word
  (`plugins/MOSImporter/MOSImporter.cpp:15–36,113–176`).
- MOS V2 stores the bitmap dimensions, block count and block-table offset.
  Each 28-byte record gives the PVRZ page number, source X and Y, width and
  height, then destination X and Y. The importer opens `mos%04d` on demand
  and reuses the last page for consecutive blocks. It decodes the requested
  source rectangle, then copies whole rows into a zero-filled bitmap. Later
  blocks replace earlier pixels, including their alpha. Uncovered pixels
  stay transparent
  (`plugins/MOSImporter/MOSImporter.cpp:38–41,47–75,86–110`). A block whose source rectangle
  leaves its page gets no sprite: `PVRZImporter::GetSprite2D` logs "Out-of-bounds access"
  (`PVRZImporter.cpp:107–110`), and the MOS and BAM V2 blits skip only that block
  (`MOSImporter.cpp:57–60`, `BAMImporter.cpp:213–216`). IWD:EE's `GOPSNDSB` reads up to x = 995
  from its 512-wide page 28. The port's `PvrzBlockReader` used to throw and lose the whole image;
  it now logs the block and skips it (EE-CHU-2).
- The same plugin rule covers the importers' two resource-side dependencies, and neither is a
  per-call service in GemRB:
  - **decompression** — `MOSCV1` (and `BAMCV1`) go through `DecompressStream`
    (`MOSImporter.cpp:13–21`, `BAMImporter.cpp:24–33`, `Plugin.h:46–57`) → `ZLibManager`; the
    port falls back to the installed zlib codec (`setZLibCodec`, wired at boot) and treats a
    caller's `compression` option as an override. `parseMosSync` used to throw
    "needs a CompressionService" for callers that did not thread one — of the retail
    install's 617 MOS files only 24 are `MOSCV1` containers — 431 are `MOS V1`
    and 162 `MOS V2` — so the zlib fallback covers those 24, and the V1/V2
    decoders are the ones that open everything else.
  - **PVRZ pages** — a MOS V2 / BAM V2 block record names a `mos%04d` page that the importer
    opens through gamedata (`MOSImporter.cpp:47–110`, `BAMImporter.cpp:177–231`). The page
    source is installed at boot (`setPvrzPageSource`) and the per-call `scheduler` option wins;
    without it a V2 decode refused with "needs a resource source".
- The three headers, at their documented offsets (all little-endian; the
  [fixture test](../../test/resources/bitmap-resources.test.js) writes every
  field by hand). Each number below is relative to the structure its row names — the
  file for a header, the 28-byte block record for a V2 block — never to the enclosing
  container:

  | Structure         | Layout                                                                                                                                                                                                                                                       |
  | ----------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
  | MOS V1 header, 24 | 0 signature `MOS V1  `, 8 width u16, 10 height u16, 12 columns u16, 14 rows u16, 16 block size u32 (64), 20 palette-table offset u32                                                                                                                         |
  | MOS V1 tables     | block i's palette at `paletteOffset + 1024·i`; its pixel offset at `paletteOffset + 1024·cols·rows + 4·i`; the bytes start at `paletteOffset + 1024·cols·rows + 4·cols·rows + offset`                                                                        |
  | MOS V2 header, 24 | 0 signature `MOS V2  `, 8 width u32, 12 height u32, 16 block count u32, 20 block-table offset u32                                                                                                                                                            |
  | MOS V2/V2 block   | 0 PVRZ page u32, 4 source x, 8 source y, 12 width, 16 height, 20 destination x, 24 destination y                                                                                                                                                             |
  | PVRv3 header, 52  | 0 signature `0x03525650`, 4 flags, 8 format low u32 (7 = DXT1, 11 = DXT5), 12 format high u32 (0), 16 colour space u32 (0), 20 channel type u32 (0), 24 height u32, 28 width u32, 32/36/40/44 depth, faces, surfaces, mipmaps (each 1), 48 metadata size u32 |

  A V1 block run is `bw × bh` bytes with `bw = w % 64` on the last column (64 when
  it divides) and the same rule for `bh`, so the edge blocks are narrower, not padded.

- The port decodes a rectangle straight into the picture it belongs to, with one table of four colours and
  one of eight alphas for all blocks. The results are upstream's to the bit; a million pixels take 2.4 ms
  instead of 24 (PVRZSPEED-1).
- A PVRZ resource starts with a length word followed by zlib-compressed PVRv3
  data. The importer also accepts raw PVRv3. PVRZ rectangles use the
  DXT1/DXT5 decoder shared with TIS
  (`plugins/PVRZImporter/PVRZImporter.cpp:17–49,105–123,206–374`). The tile
  composition those pages feed — WED overlays, TIS tiles and their draw-time order — is
  [map rendering](../presentation/map-rendering.md)'s (rule 25); this page owns the codecs.
- Decompression is **not a caller service**. On a non-PVR first word the importer
  calls `DecompressStream` (`PVRZImporter.cpp:18–28` → `Plugin.h:46–57`), which
  inflates the rest of the stream through `CacheCompressedStream` →
  `ZLibManager` (`core/Streams/FileCache.cpp:20–43`). The compressor is an engine
  plugin, always present; the port therefore falls back to the installed zlib
  codec (`setZLibCodec`, wired at boot) exactly like `parseBamSync`, and a
  `compression`/`inflate` option is only an override. Requiring every caller to
  thread the service left retail EE tilesets decoding to nothing: `AR0600`'s nine
  PVRZ pages failed with "unsupported file format" and the whole floor composed
  blank until the boot wiring above landed.

The JavaScript importer returns RGBA bytes to its caller. It reports a missing
page or an out-of-bounds rectangle as an import error so the host can log the
failure. GemRB assumes the page loaded and writes destination rows directly.
Its PVRZ importer logs an out-of-bounds source and returns an empty sprite
(`plugins/MOSImporter/MOSImporter.cpp:50–71`,
`plugins/PVRZImporter/PVRZImporter.cpp:105–114`).

### BAM frame lookup slots and 0xffff

A BAM V1 carries a frame-lookup table (FLT) whose slots each name a physical frame; a cycle's
`FirstFrame + FramesCount` index the FLT, not the frame array (`CacheFLT`,
`BAMImporter.cpp:233–250`). Shipped water/animation BAMs (`WPLA*`, `WPLB*`) fill unused slots with
`0xffff`, which `AnimationFactory.h:19` names `index_t(-1)` — an intentional "no frame here".
GemRB indexes `frames[FLTable[i]]` with no bounds check (`AnimationFactory.cpp:36,54`), i.e. past
the end of the vector. The port reports such a slot as an empty frame instead: `Bam.decodeFrame`/
`decodeFrameIndices` return `null`, and `AnimationFactory.getFrameWithoutCycle` already yielded
`null`. A slot that names a frame outside the table without being `0xffff` is still an error (a
corrupt file). The retail install's 17,188 BAMs are 15,104 `BAMCV1` containers, 1,057 `BAM V1` and
1,027 `BAM V2`. Decoding every cycle-logical frame of the 16,161 V1-family files
visits 5,860,185 slots, 35,285 of them `0xffff` holes — 5,824,900 real frames — and raises
no error; the 1,027 BAM V2 files carry 3,740 cycle-logical frames and take the PVRZ block
path instead. `packages/engine-docs/test/resources/bitmap-resources.bg2ee.test.js` walks the KEY and parses
all 17,188 files, so any of these four numbers drifting reddens it.

The table has as many slots as the last cycle needs. A cycle without frames needs none: upstream counts its first frame too, and five such
cycles at 65535 cost `MGO2SDE` of IWD:EE its whole table (BAMEMPTY-1).

## BAM V1 header, frame and cycle layout

GemRB `plugins/BAMImporter/BAMImporter.cpp:47–110`. Offsets are relative to the structure the row
names; all little-endian.

| Structure       | Layout                                                                                                                                                                                                    |
| --------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Header, 24      | 0 signature `BAM V1  `, 8 frame count u16, 10 cycle count u8, 11 transparent palette index u8, 12 frame-table offset u32, 16 palette offset u32, 20 frame-lookup (FLT) offset u32                         |
| Frame, 12       | 0 width u16, 2 height u16, 4 origin x s16, 6 origin y s16, 8 data offset u32 whose **bit 31 clear means RLE** (`frame.RLE = (offset & 0x80000000) == 0`, `:84`) and whose low 31 bits are the byte offset |
| Cycle, 4        | 0 frame count u16, 2 first logical frame u16 — for both versions (`:97–98`), so a cycle entry is four bytes, not twelve                                                                                   |
| Palette, 1 024  | 256 entries of blue, green, red, alpha; an alpha byte of 0 is stored as 255 (`:110–119`), so the palette itself cannot express transparency                                                               |
| FLT, 2 per slot | one u16 per cycle-logical frame, mapping it to a physical frame; `0xffff` is `index_t(-1)` (see [the lookup slots](#bam-frame-lookup-slots-and-0xffff))                                                   |

The transparent pixel is the header's **byte 11** (`CompressedColorIndex`), not a palette colour and
not the palette's alpha byte: it is handed to the RLE and paletted pixel formats
(`BAMImporter.cpp:152,164,170`), and the port's `applyPalette` gives that index alpha 0 while keeping
its palette RGB — measured on the fixture, index 0 decodes to `0, 255, 0, 0`, not to black. Dimensions are
unsigned and origins signed (`core/Streams/DataStream.cpp:76–96`, `BAMImporter.cpp:78–79`), so a frame
may sit at a negative origin.

**Measured on stock BG2:EE `BOLT.BAM`** (a `BAM V1`, 2 745 bytes): frame count 30 at offset 8, cycle
count 5 at 10, frame table at 24, palette at 404 = 24 + 12·30 + 4·5, FLT at 1 428 = 404 + 1 024, and
the five cycles at 384 read `(6,0) (6,6) (6,12) (6,18) (6,24)` — six frames each, first frames
ascending by six. The palette's first entry is `00 ff 00 00`, the pure green an index-0 entry
usually is. [The layout fixture](../../test/resources/bitmap-resources.bam-layout.test.js)
writes every field by hand and [the BG2:EE census](../../test/resources/bitmap-resources.bg2ee.test.js)
re-reads the same numbers from the installed file.

## BAM V2 sprite frames

The BAM V2 header is **32 bytes**: 0 signature `BAM V2  `, 8 frame count u32, 12 cycle count u32,
16 block count u32, 20 frame-table offset, 24 cycle-table offset, 28 block-table offset
(`BAMImporter.cpp:43–70`). It carries the frame, cycle and block-table sizes and offsets.
Each frame stores its origin and dimensions plus a start index and count into
the shared block table (`plugins/BAMImporter/BAMImporter.cpp:39–99`).
Both BAM versions read unsigned 16-bit dimensions and signed 16-bit frame
origins (`BAMImporter.cpp:78–79`, `core/Streams/DataStream.cpp:76–96`).

BAM V2 uses the same 28-byte block records and `mos%04d.pvrz` names as MOS V2.
It starts each sprite with transparent pixels, copies the frame's blocks in
table order, and retains the most recent page from frame to frame
(`BAMImporter.cpp:177–231`). The animation factory uses an identity lookup
table for V2 (`BAMImporter.cpp:267–278`). See
[actor animations](../presentation/animation-stances.md#flt-bam-v1-cycle-indices-are-logical-slots-not-frame-indices)
for the V1 lookup rules.

## Window backgrounds and hit testing

`CHUImporter` attaches the decoded sprite to the window before creating its
controls. The browser preview draws that same sprite
(`plugins/CHUImporter/CHUImporter.cpp:412–425`,
`core/GUI/View.cpp:224–233`). The port keeps decoded MOS sprites in the
resource cache so repeated previews can reuse the pixels.

`View::SetBackground` marks the view dirty. An opaque background color or a
sprite format without alpha or a color key makes the view opaque. Otherwise,
the view samples its background at the hit point. A pixel with zero alpha
allows a hit to reach the next view underneath
(`core/GUI/View.cpp:49–55,491–530`).

`Sprite2D::GetPixel` samples sprite-local coordinates using the buffer pitch.
Mirror flags reverse the iterator along their axes. Paletted formats respect
their color key and true-color formats use their alpha mask or packed key
(`core/Sprite2D.cpp:13–37,67–88`, `core/Video/Pixels.cpp:157–204`).
For RLE sampling the port expands the packed pixels through the last row it
needs. This preserves positions inside transparent runs where the compressed
byte offset alone is insufficient
(`core/Video/Pixels.cpp:15–26`, `core/Video/RLE.h:12–47`).

## CHU button images

Character portrait controls load an ImageMgr through the actor's portrait
reference (`Actor.cpp:6518–6525`). ResourceManager tries the supported
image types (`ResourceManager.cpp:185–226`). BMP and PNG use the same
sprite contract. PNG provides an indexed sprite with its palette and
color key, or a full RGBA sprite for truecolor images
(`PNGImporter.cpp:126–199`). The stock Records test checks the original
fallback image and switches to a PNG on the normal party selection event.

Records uses GUIREC windows 18 and 19 for the built-in and custom portrait
pickers (`GUIPortraitCommon.py:47–136,235–405`). The custom lists expose
PNG files when the engine's PNG plugin is available
(`Interface.cpp:2281–2286`). The profile portraits directory is mounted
ahead of the installation directory, so the previews and actor portraits
resolve the same files the picker lists (`Interface.cpp:262–263,352–354`).
Applying a portrait sets both actor references. `Actor::SetPortrait`
raises the event that refreshes the party sidebar through the `PORTWIN`
alias (`Actor.cpp:9242–9262`, `Interface.cpp:728–735`).

The importer resolves the authored unpressed, pressed, selected and disabled
indices inside the specified BAM cycle. `GUICTRL` with unpressed index zero
is a text-only placeholder. A failed lookup keeps the control with empty
image slots. `IGNORE_BUTTON_FRAMES` selects frame 2 in cycles of length three
or four and uses frame 3 for disabled in a four-frame cycle. `UPPER_BUTTON_TEXT`
sets the capitalization flag, and a zero-width window sets `NO_IMAGE`
(`plugins/CHUImporter/CHUImporter.cpp:41–116,439–442`).

Those indices are **cycle-relative**: `AnimationFactory::GetFrame(index, cycle)`
indexes inside the named cycle, so an index at or past that cycle's frame count,
or a cycle past the BAM's cycle count, resolves to `nullptr`
(`core/AnimationFactory.cpp:44–55,65–70`). The importer stores the empty holder
without a word (`plugins/CHUImporter/CHUImporter.cpp:95–113`) and
`Button::DrawSelf` skips a null image (`core/GUI/Button.cpp:141–142`), so such a
button paints **nothing** in exactly that state, often the visible one. The
shipped CHUs do this a lot: 230 out-of-range button frame indices in BG2:EE, 302
in BG:EE, 222 in IWD:EE and 36 in PST:EE (all of them on buttons, no scrollbar
or slider record among them). BG2:EE's inventory slots are the visible case:
`GUIINV` controls 62 and 63 ask for `INVBUT` cycle 0 frame 4 (unpressed) and 5
(pressed), while `INVBUT` is a BAM V2 with two cycles of four frames, so both
slots keep only their selected and disabled art. Every
`STARTMBT`/`GUBOTC`/`GUIBTBUT` disabled frame is missing the same way.

Cycle-relative is GemRB's law and therefore this port's (AGENTS.md rule 1), and
it is a deliberate non-fix: the indices read as if the CHUs meant _global_ BAM
frame numbers (`INVBUT` frames 4 and 5 are the first two frames of cycle 1, a
believable pressed pair), but GemRB resolves them per cycle and every pixel
matches it. Do not "correct" the indexing.

What the port does add, as a marked rule-12 port addition, is the report GemRB
lacks: **one** `WARNING` per imported control whose authored index is out of
range, naming the pack, window and control, the BAM, the cycle, its frame count
and every offending index —

`GUIINV window 2 control 62: BAM 'INVBUT' cycle 0 has 4 frames; frame index out of range (unpressed 4, pressed 5), so those button states paint nothing`

A frame count of 0 means the cycle itself is out of range or empty (`GUIREC`'s
buttons 112+ ask for `GUISTMSC` cycle 10 against a four-cycle BAM), and the
message names that cycle. The paint is untouched: the nulls are still stored,
so the pixels stay byte-identical to GemRB's.

The base image follows the button state. Fake pressed and fake disabled use
the corresponding pressed and disabled sprites. Locked states use the
unpressed sprite. The blitter subtracts the sprite's frame origin and clips
to the control. Hit testing always samples the unpressed sprite after the
view's own hit test. Text-only buttons and buttons with pictures accept hits
within the control regardless of the unpressed image
(`core/GUI/Button.cpp:107–143,645–655`, `core/Video/Video.cpp:178–202`).

In GemRB, `SetState` also synchronizes the view's disabled flag and can update
the selected control's dictionary group (`Button.cpp:315–335`). The preview
draws the default unpressed state.

## CHU slider images and steps

CHU slider records give a MOS track, two references into BAM cycle zero,
signed knob coordinates, a signed step width, and an unsigned step count.
GemRB reads the cycle field and resolves the knob frames from cycle zero.
If the BAM is missing, the slider shows its background alone
(`plugins/CHUImporter/CHUImporter.cpp:167–203`,
`core/Streams/DataStream.cpp:76–81`, `core/GUI/Slider.h:57–65`).

The view draws the background color followed by the sprite. The slider
blits its current knob at the control origin plus the authored knob position
and the horizontal step offset (`core/GUI/View.cpp:204–235`,
`core/GUI/Slider.cpp:22–35,92–109`). Direct position assignment accepts
the step count as its upper bound. A pointer beyond the final step selects
count minus one. Inside the range, GemRB compares with the preceding index
plus the step width. A point selection emits a value-change action only when
the knob position changes (`Slider.cpp:38–81`).

A press on the knob uses its frame origin to choose the grabbed sprite.
A press on the track selects a step. Motion while held keeps updating that
step, and release or lost browser pointer capture restores the regular
sprite. The focusable browser slider moves one step with Left or Right
(`Slider.cpp:111–156`).

## Scrollbar references in CHU

The text area's normal font is at `0x0e` and the initials font at `0x16`
(`plugins/CHUImporter/CHUImporter.cpp:267–270`, NearInfinity:
`src/org/infinity/resource/chu/Control.java:214–222`).

The format reference describes 32-bit control references and an all-ones
sentinel. GemRB reads the low word when linking a text area and scrollbar
and treats `0xffff` as unlinked. A scrollbar resolves six images in order
from its authored BAM cycle. An already-created text area takes ownership
of the bar. When the scrollbar appears first, the text area looks up the
bar on creation (`plugins/CHUImporter/CHUImporter.cpp:258–289,337–373`).
Attaching them combines the frames, adjusts the text margins and sets the
scroll increment to the regular font's line height
(`core/GUI/TextArea.cpp:528–531,660–686`).

GemRB fits the control to the widest of its six sprites. The default value
range spans the pixel height left after subtracting the two arrow heights
and the thumb height. Drawing selects the active arrow sprites, tiles the
trough with a clip between the arrows, and centers the thumb over that
trough. The check for arrow-only bars compares the down arrow's drawing Y
with the sum of both arrow heights (`core/GUI/ScrollBar.h:70–83`,
`core/GUI/ScrollBar.cpp:37–45,104–157`).

Arrow presses and wheel events change the value by whole steps. A trough
click centers the thumb under the pointer and begins a drag. Clicking the
thumb itself preserves the grab point across drag updates. The value is
rounded after mapping the pixel travel to the configured range. A changed
value emits a control action (`ScrollBar.cpp:47–102,160–239`,
`core/GUI/Control.cpp:119–145`). The JS bar keeps the grab offset per control
to avoid moving another bar's shared BAM sprite, and clamps unusable thumb
travel to zero.

`ScrollView` installs the bar above its content, sets its range to the
content overflow, and binds value changes to the negated vertical content
origin. The bar hides and collapses its width when the content fits or
the scroll view ignores events. A visible bar reserves width on the left
or right edge. A bar inside the content's width draws above the content
without reducing the available space
(`core/GUI/ScrollView.cpp:111–217,236–271`).

The content view grows to at least the dimensions of its scroll view and
uses the enclosing size of its child frames when they extend farther.
Immediate scrolling clamps each origin component between the negative
overflow and zero. The vertical wheel handler on the scroll view uses one
bar increment per event regardless of the delta magnitude. The bar itself
uses the delta in steps (`ScrollView.cpp:15–68,273–379,381–390`,
`ScrollBar.cpp:211–221`).

The browser preview recurses through the nested views in window coordinates
and clips the content to `ContentRegion`; the scrollbar draws above that
clip (`ScrollView.cpp:65–84`, `core/GUI/View.cpp:194–201,320–336`). Animated
scroll transitions are ported, not deferred: a nonzero duration starts a
`PointAnimation` (`ScrollView.cpp:331–352`), `WillDraw`/`DidDraw` draw at the
interpolated origin and then restore the true one (`:221–234`, `ScrollView.h:34,64`), and the
port's `scrollTo(point, duration)` with `willDraw`/`didDraw`/`isAnimated` mirrors both
(`packages/engine/src/core/GUI/ScrollView.js`), pinned by the scroll-view suite's "time-animates
ScrollTo and only needs redraws while animating" case
(`packages/engine/test/gui-scrollview.test.js:92`). Horizontal scrollbar attachment is the part
upstream leaves as a TODO — `SetHScroll` is an empty stub (`:148–152`) and the port keeps
`hscroll = null`. Arrow keys move by a ten-pixel `amount` gated by `CanScroll` (`:354–378`). Its
drag handler moves the content by the mouse delta while the action button is down
(`ScrollView.cpp:116–151,219–233,296–304,360–400`).

## BAM fonts and plain text layout

The font manager reads frame 0 of cycles 0 and 1 for the baseline and line
height of a multi-cycle font. A numeric one-cycle font uses a zero baseline
and maps its frames from ASCII `0`. Multi-cycle glyph IDs are
`((frame << 8) | (cycle & 0xff)) + 1`. Each frame resolves through the BAM
frame lookup table. Characters sharing a physical sprite alias the same
glyph. The state font corrects the Y anchor for the first frames of cycles
254, 153, and 154 when their X anchors are positive
(`plugins/BAMImporter/BAMFontManager.cpp:34–100`). The port applies that
correction to the glyph, so the cached sprites stay usable by other controls.

GemRB resolves the font aliases, sizes and preferred resource type from
`fonts.2da` (`core/Interface.cpp:1248–1286`,
`core/ResourceManager.cpp:185–213`). BG2:EE's Records ability names use
`NORMAL`; the browser now loads the preferred TTF from the game data for
CHU labels. Classic BG2 uses the same font resref for the ability values.
The font sheet uses the font's authored palette, with index zero transparent.
For a background font the original palette supplies the background pass,
and its RGB inverse supplies the foreground pass. Preserving both palettes
keeps dark ink and light outlines in the correct passes
(`Font.cpp:124–160`).

`StringSizeWidth` stops at a newline. `StringSize` accounts for explicitly
broken lines, commits words at whitespace, and can force a mid-word break
if the word starts an empty line and exceeds its width. Carriage returns
consume no space. Its metrics report the consumed character count and
whether the break split a word (`core/GUI/TextSystem/Font.cpp:541–667`).
Glyph placement in GemRB skips carriage returns and line feeds and applies
kerning within the printed word (`Font.cpp:405–484`).

Plain `TextArea` content now flows into a `TextContainer` with one font.
The width comes from `ContentRegion` and the authored text margins. The
measured height includes each line and the vertical margins, so overflow
controls the scrollbar. `SetText` clears the old content and scroll offset
before laying out the replacement. If no glyph fits, the port retains
GemRB's two-row guard even after preceding rows have fit
(`core/GUI/TextSystem/TextContainer.cpp:86–215,290–294,564–623`,
`core/GUI/TextArea.cpp:280–317,356–360,389–397,743–764`). For unmarked
text with a separate initials font, the first non-whitespace character
occupies its glyph's full dimensions. A glyph taller than the body line
reserves three extra horizontal pixels, and wrapped lines avoid that
rectangle (`TextArea.cpp:477–503`). Port deviation (rule 25; CAPLINE-1): a glyph counts as
taller only from one and a half lines on. An outline font's G is one pixel over the line in BG2:EE's
character creation, and reserving that pixel moved the first letters of the next lines. In markup, `[cap]` swaps both the
font and its colors, while `[color]` changes the foreground and keeps
the configured background (`GemMarkup.h:63–72`, `GemMarkup.cpp:145–226`).
The `[int=…]` tag reads a base-zero unsigned integer prefix and narrows it
to a single UTF-16 code unit for glyph lookup. `[+int=…]` keeps the
preceding text in the same run when the next tag flushes it
(`GemMarkup.cpp:186–209,222–230`). The Record screen uses glyph 189 for
the fractional attack and switches to the initials font for effect icons
(`GUIREC.py:435–443`, `GUIRECCommon.py:643–647`).

## CHU preview input and record text

Window recursively hit-tests its subviews and tracks the initial mouse-down
target. Motion past the ten-pixel integer drag radius goes to that target while the
button is held, even when the pointer leaves the scrollbar. Scrollbars opt
into receiving release outside their bounds. Wheel events start at the
current hit and can reach a parent scroll view through the View event chain
(`core/GUI/Window.cpp:364–422,543–614`, `core/Geometry.h:22–36`, `core/GUI/EventMgr.h:251`,
`core/GUI/ScrollBar.h:61`, `core/GUI/View.cpp:662–684,749–770`). The web
preview supplies window-local points and captures the primary pointer.
Losing pointer capture or closing the preview clears the tracked press.
Wheel events use the same SDL sign convention as the world adapter, with
one step per DOM event.

The authored Record window sets the initials to `ColorWhitish`, updates
the `MAGESCHOOL` variable for TLK expansion, and assigns the full
`GetStatOverview` result to control 45. Level Up uses the same formatter
with its preview level differences. The blocks run from class titles and
state icons through combat details, proficiencies, abilities, resistances,
and weapon style (`GUIScripts/GUIREC.py:68–86,210–212,256–277`,
`GUIScripts/GUICommon.py:673–680`).
Saving throws show the modified value and the difference from the base
when it changes. Lore clamps at zero, proficiency ranks repeat `+`, and
zero resistance rows are omitted
(`GUIScripts/GUIREC.py:447–453,516–557,578–635`,
`GUIScripts/GUIRECCommon.py:611–655`, `plugins/GUIScript/GUIScript.cpp:6140–6150`).
Effect descriptions are resolved from `statdesc` strrefs by the formatter,
and the active AI script comes from the actor's class script slot
(`GUIREC.py:398–411,506–512`, `GUIScript.cpp:6221–6233`).

Thief skills read the actor's stat and consult the corresponding row in
`thiefscl.2da`. The row is eligible when the class and kit columns sum to
a nonzero value. Negative stats are suppressed. BG2 and BG2:EE read
`MOVE_SILENTLY` for the stealth stat. The native BG2:EE tables retain
resource priority. The classic demo can fall back to GemRB's GPL
`thiefscl.2da` and `thiefskl.2da` for the Record and Level Up paths
(`GUIRECCommon.py:23,483–500`, `GUIREC.py:475–502`,
`Interface.cpp:395–401,418–422`).

Level Up falls back to the base class when the kit column is absent
from `thiefscl`. The same resolved class or kit controls `thiefskl`
starting and per-level points. `thiefscl` excludes rows with numeric
zero. During redraw, `skills.2da` controls whether a displayed row's
buttons can be used. The initial button value is the authored skill index
from the filtered list, and the handler adds the scroll offset
(`LUSkillsSelection.py:177–193,223–274,324–358,369–424`,
`GUIScript.cpp:658–669`).

Skill picker controls vary by game and mode. BG2 and EE Level Up
use hint control 110 and a dedicated row-press column. EE dual class
maps the first pair to controls 9 and 10. Character creation uses its
own labels, hint and scrollbar, with four rows in classic games and six
in EE. Dual class and character creation proxy events to their scrollbar.
Classic PST reverses the plus/minus order and creates a 1×1 hint TextArea
(`LUSkillsSelection.py:74–150`, `GUIClasses.py:183–185`).

The Dual Class wizard gives Return and Escape to each window's scripted
default and back/cancel controls. Completing proficiencies opens the next
applicable child and closes the proficiency window beneath it. A thief's
skill window stays modal until Done or Back. Back returns to the prior step
and discards pending skill allocations
(`DualClass.py:64–95,247–287,321–333,474–484,504–625`).

Multiclass headers expand each class's tokens immediately in the order of
the combined class name, splitting XP across the classes. A kit replaces
the title for its owning class. Dual-class headers show the new class
first and use that class's XP table for its next level. The original class
shows the minimum XP for its stored level and reactivates once the new
class surpasses it. Level Up's forecast applies its level difference before
the comparison. Level drain reduces the displayed active level and
selects the drained text (`GUIREC.py:283–394`,
`GUICommon.py:371–524`, `LUCommon.py:15–25`).

Window checks its own hotkey table before sending key down or key up to
the focused view. The focus target can decline focus, and a current focus
can refuse to leave. Key events go directly to the view's event proxy when
one is installed. An unhandled key reaches Window, where unmodified Escape
closes it. Enter invokes a focused control's default click action when one
is bound. Window next offers unhandled keys to its own ScrollView before
its event proxy (`core/GUI/Window.cpp:79–91,293–317,466–486,632–692`,
`core/GUI/View.cpp:67–74,686–699`, `core/GUI/View.h:218–219`,
`core/GUI/Control.cpp:70–92,328–335`).

The scrollbar advances one configured line step on Up and Down while the
thumb is idle. Left and Right are consumed by a focused vertical bar and
leave its value unchanged. The plain TextArea forwards keys to its
ScrollView, which uses ten-pixel deltas and requires both content axes
to pass its bounds check (`core/GUI/ScrollBar.cpp:241–262`,
`core/GUI/TextArea.cpp:753–760`, `core/GUI/ScrollView.cpp:294–299,354–379`).
The DOM preview lets Tab move between text areas and visible scrollbars.
While a preview element has focus, its keys stay within the preview.

## Window content and the shared scrollbar

A `Window` is a `ScrollView`. CHU controls attach to its content view while
the window's backdrop and root scrollbar stay fixed. Wheel input reaches
the nearest ScrollView that handles it. A blank hit or a disabled target
sends the wheel event to Window. The browser intersects text and focus
targets with each ancestor's content clip as the window scrolls
(`core/GUI/Window.cpp:18–29,543–569,670–692`,
`core/GUI/ScrollView.cpp:65–84,273–287`,
`plugins/CHUImporter/CHUImporter.cpp:412–475`).

An attached view notifies every ancestor of the addition or removal and
receives the containing Window reference. Window tracks controls through
these notifications, so a scrollbar attached to a TextArea retains its
authored ID. Removing a subtree clears pointer tracking for its descendants
and offers focus to an eligible remaining control
(`core/GUI/View.cpp:419–488,534–553`, `core/GUI/Window.cpp:79–119`).

A scriptable view's `Window` attribute is the owning `Window` returned by
`View::GetWindow()`, not its immediate `superView`; nested controls can have a
plain container between themselves and the window
(`plugins/GUIScript/GUIScript.cpp:13523–13536`, `core/GUI/View.cpp:467–473`).
Callbacks that need `Window.GetControl` must resolve through this owning-window
contract.

The BG2 and BG2:EE `SBGLOB` template uses `GUISCRCW` cycle zero in frame
order `0, 1, 2, 3, 5, 4`. The port's two EE game types have their own rows in that table: `iwdee`
uses BG2:EE's, and `pstee` uses pst's `CGSCRL1`, which PST:EE ships, in frame order 0–5. Without a
row, the lookup falls back to the demo's `scrlbar1`, and PST:EE got no template at all (EE-CHU-1). ScrollViews copy the template, sharing sprites and
keeping their own values and state. The default bar aligns to the right
edge and resizes with its viewport. Authored bars replace it, and TextArea
uses the normal font's line height as its step
(`GUIScripts/Main.py:44–50`, `GUIScripts/GUIClasses.py:14–39`,
`plugins/GUIScript/GUIScript.cpp:2022–2042`,
`core/GUI/ScrollBar.cpp:18–25`, `core/GUI/ScrollView.cpp:111–146`,
`core/GUI/TextArea.cpp:222–246,660–686`).

## Window manager input

WindowManager routes keys to the modal window or first visible window
that accepts events. Mouse events test visible windows in stack order,
including visible controls over transparent window art. A disabled window
blocks input from reaching windows below it. A modal window is the only
target, including for pointer events outside its frame
(`core/GUI/WindowManager.cpp:334–397,456–473`,
`core/GUI/Window.cpp:329–342`). The host must deliver presses on the engine
surface unchanged: a host-level modal guard that cancels `pointerdown` also
suppresses the compatibility mouse press and makes every modal control
unclickable. Modal isolation belongs to `NextEventWindow`, not to a second
input gate.

A press records the target window. Motion with a button held continues
to that window, and the final release clears tracking after dispatch.
The manager leaves that final release unconsumed. Closing or reordering
the tracked window relinquishes the capture when it leaves its position
in the stack (`WindowManager.cpp:196–239,260–298,399–428`). The CHU preview
now hands screen-relative DOM points through EventMgr and WindowManager.
The manager converts them to window coordinates before dispatch, and the
preview repaints on release even when the manager returns false.

## Records Information

Ordinary buttons show the pressed BAM frame on primary down and dispatch
the default click action on primary release over the same control.
A disabled control or a release outside that control cancels the press.
The browser also cancels it on lost capture
(`core/GUI/Button.cpp:315–335,460–505`, `core/GUI/Control.cpp:273–296`,
`core/GUI/Window.cpp:406–422`). The port covers the default click and
ordinary press state, and the three laws this section used to list as pending are
ported and pinned: the held-button repeat timer (`packages/engine/src/core/GUI/Control.js:156–176,300–306,336–347,437–449`,
by `packages/engine/test/gui-control-actions.test.js:116`), drag-and-drop
(`Button.js:787–811`, by `packages/engine/test/gui-dragop.test.js:128`), and the
checkbox/radio dictionary updates (`Button.js:215–233`, by
`packages/engine/test/gui-dictvar.test.js:75`).

BG2 Records window 2 uses control 1 to load Information window 4 from
`GUIREC`. Control 24 closes the window and acts as Escape. The underlying
window and world receive no pointer or keyboard events from the preview
while the modal is open. The gray modal shadow is a half-transparent black
pass below the modal art
(`GUIScripts/GUIREC.py:33–72,666–769`, `core/GUI/Window.h:48–55`,
`core/GUI/WindowManager.cpp:691–706`). The browser projects modal captions
into DOM text over the authored art.

Information reads the selected actor's long name and PCStats, plus raw
totals and truncated shares of the whole party for chapter and lifetime
kill counts and kill XP. Zero party totals display 0%. Favorites use the
first maximum count, and their TLK refs come from the spell name and
identified weapon name (`GUIScripts/GUIREC.py:682–766`,
`plugins/GUIScript/GUIScript.cpp:5470–5489,5739–5790`). Class titles use
`CLASTEXT`, `CLASSES` and `KITLIST`, with explicit title, multiclass,
dual-class and fallen-class branches (`GUIScripts/GUICommon.py:263–430`).
Time in party subtracts the join date adjusted by away time from the game
clock. It sets the `GAMEDAYS` and `HOUR` tokens with 7,200 seconds per day
and 300 per hour (`GUIScripts/GUICommon.py:682–721`,
`plugins/GUIScript/GUIScript.cpp:4793–4799`).

### Biography

Information control 26 opens a second gray modal, window 12 of `GUIREC`.
On BG2 and BG2:EE, the biography is the selected actor's CRE verbal string
reference at index 74. The script resolves that reference into text area 0,
whose authored scrollbar is control 1. Control 2 is Done and closes only
Biography. Escape goes through the Window default. The browser gives focus
to the biography text when it has content so the reader can scroll with the
arrow keys. Closing a modal restores the previous preview window's focus
(`GUIScripts/GUIRECCommon.py:25–28,402–417`,
`plugins/GUIScript/GUIScript.cpp:6108–6123`, `core/GUI/Window.cpp:18–29,73–77,670–692`).

New BG2 characters use the default biography at TLK reference 33347
(`GUIScripts/bg2/CharGenEnd.py:105–110`). Built-in biographies resolve through
the game TLK. Custom biographies use the current save's
[auxiliary talk table](../persistence/save-files.md#save-local-talk-table) when it is
mounted (`plugins/TLKImporter/TLKImporter.cpp:363–372`).

Records control 50 opens Customize (window 17). Its Biography button opens
window 23 for exportable PCs. The shipped classic and EE CHUs both use a
single-line edit control at ID 4. Like `GUIRECCommon.py:334–370`, the script
replaces it with an editable TextArea at the same frame and removes scrollbar 6. The browser projects the field as a native textarea for multiline input,
selection, scrolling and IME. GemRB assigns those editing operations to the
TextContainer (`core/GUI/TextArea.cpp:368–397,753–760`,
`core/GUI/TextSystem/TextContainer.cpp:860–947`). Clear returns focus to the
field. The save spec describes how the buttons commit the
[biography reference and text](../persistence/save-files.md#save-local-talk-table).

## Which art a creature has

`avatars.2da` gives each animation number its art. A number without a row takes the nearest row below it (`CharAnimations.cpp:713–739`), so a
missing row shows as the wrong creature and never as an error. The Enhanced Editions describe every animation in an INI file of that number
(IESDP, `ini_anim`), which upstream does not read. [The audit](../../../engine/test/creature-art.test.js) compares the two for every creature of
the installed games.

Port deviations (rule 25): `correctArt` in `data/unhardcoded/ee-creatures.js` corrects the rows all three games share (CREATUREART-1,
CREATUREART-2), and the profile of IWD:EE adds the creatures that only it has (IWDCREATURE-1). When an attack, a shot or a spell has no art, the
plain attack is drawn, where upstream draws nothing (POSEART-1).

## Inventory paperdolls

The inventory paperdoll picks the row for the actor's animation ID from
`pdolls.2da` and the column for the current armor level. A missing row uses
the armor-level avatar prefix with `INV` appended. The paperdoll layers the
active weapon, off hand, and helmet using the model size from the same row.
An off-hand weapon uses the `OIN` suffix. Smaller helmet models substitute
`S` for `H`. Most non-humanoid animations skip both recolouring and
equipment. Flinds and ogres retain their colours without equipment.
(`GUIScripts/bg2/GUIINV.py:140–158`, `GUIScripts/PaperDoll.py:117–141,338–373`.)

Port deviation (rule 25; DOLLART-1): `correctDolls` in `data/unhardcoded/ee-creatures.js` gives every race, sex, class and armor of the three Enhanced Editions its own figure,
such as `CGFW2INV`, as the animation INI files name them (`resref_paperdoll`; IESDP, `ini_anim`). Upstream's table shows women among the dwarves as men,
gnomes as halflings, mages of both as thieves, and thieves in chain or plate as fighters. The smallest equipment, `WPH…INV`, exists for 31 of about 63 kinds;
for the others, such as short bows and bastard swords, the size `S` is drawn where upstream shows nothing.

`Button_SetPLT` prefers PLT resources, whose bottom-up pixels carry an
intensity and a palette band. `MPAL256` supplies the ramps and intensity 255
is transparent. If PLT fails, the BAM fallback uses the first two distinct
frames of cycle zero, subtracts 80 from the second frame’s y origin, and applies
the actor's model-specific `MPALETTE` colors. The button draws these as a
composite, with the BAM hotspots positioned relative to the control origin.
(`plugins/GUIScript/GUIScript.cpp:3433–3500`,
`plugins/PLTImporter/PLTImporter.cpp:22–77`,
`core/CharAnimations.cpp:3098–3137`, `core/GUI/Button.cpp:203–221`.)
