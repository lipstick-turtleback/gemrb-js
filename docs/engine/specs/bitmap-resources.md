# MOS bitmaps and PVRZ texture pages

GemRB opens a CHU window's background through its MOS image resource when the
window's background flag is set
(`plugins/CHUImporter/CHUImporter.cpp:404–420`).

- MOS V1 stores 64×64 palette blocks with narrower or shorter blocks at the
  right and bottom edges. Each block has a 256-color palette and an offset to
  its indexed pixels. Pure green is the color key. The palette's fourth byte
  supplies no alpha to the sprite. MOSCV1 wraps the MOS stream in zlib after
  the signature and a length word
  (`plugins/MOSImporter/MOSImporter.cpp:15–36,113–171`).
- MOS V2 stores the bitmap dimensions, block count and block-table offset.
  Each 28-byte record gives the PVRZ page number, source X and Y, width and
  height, then destination X and Y. The importer opens `mos%04d` on demand
  and reuses the last page for consecutive blocks. It decodes the requested
  source rectangle, then copies whole rows into a zero-filled bitmap. Later
  blocks replace earlier pixels, including their alpha. Uncovered pixels
  stay transparent
  (`plugins/MOSImporter/MOSImporter.cpp:38–41,47–75,86–110`).
- A PVRZ resource starts with a length word followed by zlib-compressed PVRv3
  data. The importer also accepts raw PVRv3. PVRZ rectangles use the
  DXT1/DXT5 decoder shared with TIS
  (`plugins/PVRZImporter/PVRZImporter.cpp:17–49,105–123,206–360`).

The JavaScript importer returns RGBA bytes to its caller. It reports a missing
page or an out-of-bounds rectangle as an import error so the host can log the
failure. GemRB assumes the page loaded and writes destination rows directly.
Its PVRZ importer logs an out-of-bounds source and returns an empty sprite
(`plugins/MOSImporter/MOSImporter.cpp:50–71`,
`plugins/PVRZImporter/PVRZImporter.cpp:105–114`).
