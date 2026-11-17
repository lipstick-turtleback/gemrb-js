/**
 * GemRB.js engine core public surface.
 */

export { BinaryFormatError, UnsupportedFormatError } from "./binary/errors.js";
export { BinaryReader } from "./binary/reader.js";
export { ByteWriter, writeFixed } from "./binary/writer.js";
export { decodeAcm } from "./formats/acm.js";
export { openBifArchive } from "./formats/bif.js";
export {
	decryptEncrypted,
	decryptIfEncrypted,
	GEM_ENCRYPTION_KEY,
	isEncrypted,
} from "./formats/encr.js";
export { FNT_HEADER_SIZE, parseFnt } from "./formats/fnt.js";
export { encodePng } from "./formats/png.js";
export { decodePvrz, getBlockPixelMask, PVRZFormat, parsePvrz } from "./formats/pvrz.js";
export { parseVar, VAR_RECORD_SIZE } from "./formats/var.js";
export { parseVef, VEF_COMPONENT_SIZE, VEF_HEADER_SIZE, VEF_RESOURCE } from "./formats/vef.js";
export { parseVvc, VVC_SIZE } from "./formats/vvc.js";
export { parseWavHeader } from "./formats/wav.js";
export {
	parseWed,
	readDoor,
	readPolygon,
	readTileCell,
	readTileIndices,
	readWallGroups,
	TILE_SIZE,
	WALL_FLAGS,
	Wed,
	WedOverlay,
} from "./formats/wed.js";
export { parseWfx, WFX_FLAGS, WFX_SIZE } from "./formats/wfx.js";
export { RgbaCanvas } from "./render/canvas.js";
export { composeAreaView } from "./world/area.js";
export { keyAreaNames, loadableAreas } from "./world/areas.js";
