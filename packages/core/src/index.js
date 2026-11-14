/**
 * GemRB.js engine core public surface.
 */

export {
	AV_TYPE,
	avatarStance,
	avatarTablesFromUnhardcoded,
	findAvatarRow,
	IE_ANI,
	MAX_ANIMS,
	parseAvatarTables,
	SIXTEEN_TO_NINE,
	stanceAnimRef,
} from "./avatars.js";
export { decodeBase64, encodeBase64 } from "./binary/base64.js";
export { BinaryFormatError, UnsupportedFormatError } from "./binary/errors.js";
export { BinaryReader } from "./binary/reader.js";
export {
	UNHARDCODED_BG2,
	UNHARDCODED_BG2EE,
	UNHARDCODED_SHARED,
} from "./data/unhardcoded/index.js";
export { decodeAcm } from "./formats/acm.js";
export {
	AF_CRE_NOT_LOADED,
	AREA_TYPE,
	Are,
	parseAre,
	parseAreEntities,
} from "./formats/are.js";
export { serializeAre } from "./formats/are-writer.js";
export { Bam, parseBam } from "./formats/bam.js";
export {
	Action,
	Condition,
	NEXT_TRIGGER_OBJECT_ID,
	parseBcs,
	Response,
	ResponseBlock,
	ScriptObject,
	Trigger,
} from "./formats/bcs.js";
export { openBifArchive } from "./formats/bif.js";
export { decodeBmp } from "./formats/bmp.js";
export { CHU_CONTROL, CHU_HEADER_SIZE, CHU_WINDOW_SIZE, parseChu } from "./formats/chu.js";
export {
	CRE_ITEM_SLOTS,
	Cre,
	decodeCreEffect,
	encodeCreEffectV2,
	parseCre,
	serializeCre,
	swapKitWords,
} from "./formats/cre.js";
export {
	DLG_TR_ACTION,
	DLG_TR_ADDJOURNAL,
	DLG_TR_FINAL,
	DLG_TR_IMMEDIATE,
	DLG_TR_JOURNAL,
	DLG_TR_QUESTGROUP,
	DLG_TR_SOLVED,
	DLG_TR_TEXT,
	DLG_TR_TRIGGER,
	DLG_TR_UNSOLVED,
	parseDlg,
} from "./formats/dlg.js";
export { EFF_V2_FILE_SIZE, EFFECT_V1_SIZE, parseEff, readEffectV1 } from "./formats/effect.js";
export {
	decryptEncrypted,
	decryptIfEncrypted,
	GEM_ENCRYPTION_KEY,
	isEncrypted,
} from "./formats/encr.js";
export { FNT_HEADER_SIZE, parseFnt } from "./formats/fnt.js";
export { parseGam, parseGamControlStatus, parseGamNpcRoster, serializeGam } from "./formats/gam.js";
export { parseIds } from "./formats/ids.js";
export { IniFile, KeyValueGroup, parseIni } from "./formats/ini.js";
export {
	findWeaponExtHeader,
	ITEM_AT_MELEE,
	ITEM_LOC_WEAPON,
	ITM_V1,
	ITM_V2,
	parseItm,
} from "./formats/itm.js";
export { normalizeResRef, parseChitinKey, splitLocator } from "./formats/key.js";
export { Mos, parseMos } from "./formats/mos.js";
export { GamePalette, parsePal } from "./formats/pal.js";
export { applyPalette, Palette } from "./formats/palette.js";
export { palettesFromImageRows, setupPaperdollPalette } from "./formats/paperdoll.js";
export { encodePng } from "./formats/png.js";
export {
	PAF_FLAGS,
	PEF_FLAGS,
	PRO_AREA_EXTENSION,
	PRO_BASE_SIZE,
	PRO_EXTENSION_READ_SIZE,
	PRO_EXTENSION_SIZE,
	PRO_HEADER_SIZE,
	PSF_FLAGS,
	PTF_FLAGS,
	parsePro,
} from "./formats/pro.js";
export { decodePvrz, getBlockPixelMask, PVRZFormat, parsePvrz } from "./formats/pvrz.js";
export { decodeRLEData, findRLEPos } from "./formats/rle.js";
export { parseSav, serializeSav } from "./formats/sav.js";
export {
	DEFAULT_TERRAIN_FLAGS,
	PATH_MAP_FLAGS,
	parseSearchmap,
	SEARCHMAP_DIAGONAL,
	SEARCHMAP_TILE_HEIGHT,
	SEARCHMAP_TILE_WIDTH,
} from "./formats/searchmap.js";
export {
	parseSpl,
	SPL_EFFECT_V1_SIZE,
	SPL_EXT_HEADER_SIZE,
	SPL_HEADER_SIZE,
	spellNumberToResRef,
	spellResRefToNumber,
} from "./formats/spl.js";
export { parseSto, STO_V1, STO_V1_1, STORE_FLAGS, STORE_TYPE } from "./formats/sto.js";
export { parse2da, queryRow, Table2da } from "./formats/table-2da.js";
export { parseTis, Tis } from "./formats/tis.js";
export { parseTlk, TLK_FLAG_SOUND } from "./formats/tlk.js";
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
export { parseWmp, WMP_V1 } from "./formats/wmp.js";
export { createLogger, LOG_LEVEL, logFormat, mainLogger, parseLogLevel } from "./logging.js";
export { RgbaCanvas } from "./render/canvas.js";
export { DirectorySource } from "./resources/directory-source.js";
export { createGameSources } from "./resources/game-sources.js";
export { KeySource } from "./resources/key-source.js";
export { MemoryFilesystem } from "./resources/memory-fs.js";
export { EXT_BY_TYPE, extToType, TYPE_BY_EXT, typeExt } from "./resources/resource-types.js";
export { ResourceScheduler } from "./resources/scheduler.js";
export { StaticSource } from "./resources/unhardcoded-source.js";
export { composeAreaView } from "./world/area.js";
export { keyAreaNames, loadableAreas } from "./world/areas.js";
