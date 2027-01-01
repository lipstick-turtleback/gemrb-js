// SPDX-License-Identifier: GPL-2.0-or-later
// Port addition: everything that reads the files of a game, and the plain things that these readers are made of: streams, points,
// colours, strings, logging. `openGame` is the short way in.

export { ANI_DEFAULT_FRAMERATE, Animation, AnimationFlags } from "./core/Animation.js";
export { AnimationFactory, CycleEntry } from "./core/AnimationFactory.js";
// Audio mixer channels + playback presets (core/Audio/AudioSettings.{h,cpp}).
export {
	AudioPreset,
	AudioSettings,
	getChannelByName,
	SFXChannel,
} from "./core/Audio/AudioSettings.js";
export { AudioPlaybackConfig, AudioPoint } from "./core/Audio/PlaybackConfig.js";
export { Compressor } from "./core/Compressor.js";
export { DebugMode, getDebugModes, inDebugMode, setDebugMode } from "./core/Debug.js";
export { Dialog } from "./core/Dialog.js";
export {
	Effect,
	FX_DURATION,
	FX_RESIST,
	FX_TARGET,
	FX_VARIABLE_STORE_LOCAL,
	MAX_TIMING_MODE,
	SF,
} from "./core/Effect.js";
export {
	BinaryFormatError,
	GEM_EOF,
	GEM_ERROR,
	GEM_OK,
	UnsupportedFormatError,
} from "./core/errors.js";
export {
	angleFromPoints,
	area2,
	collinear,
	distance as pointDistance,
	intersectSegmentScanline,
	intersectSegments,
	left,
	plotCircle,
	plotEllipse,
	rotatePoint,
	squaredDistance as pointSquaredDistance,
} from "./core/Geometry.js";
export {
	Font,
	FontStyle,
	Glyph,
	IE_FONT_ALIGN_BOTTOM,
	IE_FONT_ALIGN_RIGHT,
	IE_FONT_ALIGN_TOP,
} from "./core/GUI/TextSystem/Font.js";
export {
	BitOp,
	CHARGE_COUNTERS,
	GFFlags,
	setBits,
	strtosigned,
	strtounsigned,
	validSignedNumber,
	validUnsignedNumber,
} from "./core/globals.js";
export { ImageFactory } from "./core/ImageFactory.js";
export { ImageMgr } from "./core/ImageMgr.js";
export { ImageWriter } from "./core/ImageWriter.js";
export {
	CHG,
	IE_ITEM,
	IE_ITEM_RECHARGE,
	ITEM_AT,
	ITEM_LOC,
	ITEM_TARGET,
	ITMExtHeader,
	Item,
	PROJ,
} from "./core/Item.js";
export {
	DiffMode,
	IE_VARIABLE_SIZE,
	ieStrRef,
	ieVarsMap,
	isStar,
	makeVariable,
	RESREF_SIZE,
	scriptNameEquals,
} from "./core/ie_types.js";
export { Logger, LogLevel, LogMessage, LogWriter } from "./core/Logging/Logger.js";
export {
	ANSIColor,
	createStdioLogWriter,
	createStreamLogWriter,
	StreamLogWriter,
} from "./core/Logging/Loggers/Stdio.js";
export {
	addLogWriter,
	defaultRuntimeLog,
	error,
	flushLogs,
	getMainLogLevel,
	log,
	logData,
	logMsg,
	setConsoleSink,
	setConsoleWindowLogLevel,
	setMainLogLevel,
	toggleLogging,
} from "./core/Logging/Logging.js";
export {
	applyLogLevelEnv,
	CATEGORY_DEBUG_MODES,
	categoryOf,
	createLogger,
	LOG_CATEGORIES,
	LOG_LEVEL,
	LOG_OFF,
	LogCategory,
	logFormat,
	logLevelName,
	logTo,
	mainLogger,
	OWNER_CATEGORY,
	parseLogLevel,
	routeGemRBLog,
} from "./core/Logging/MainLogger.js";
export { Hash, Hasher, MurmurHash, MurmurHash3_32 } from "./core/MurmurHash.js";
export { MusicMgr } from "./core/MusicMgr.js";
export {
	clampToOrientation,
	flipOrientation,
	getMathyOrientation,
	getNextFace,
	getOrient,
	MAX_ORIENT,
	nextOrientation,
	Orient,
	orientedOffset,
	prevOrientation,
	randomOrientation,
	reduceToHalf,
	reflectOrientation,
	SixteenToFive,
	SixteenToFive2,
	SixteenToNine,
} from "./core/Orientation.js";
export { applyPalette, PALETTE_SIZE, Palette, RGBModifier } from "./core/Palette.js";
export { Plugin } from "./core/Plugin.js";
export { PluginMgr } from "./core/PluginMgr.js";
export { GemPolygon, WallPolygon, WF } from "./core/Polygon.js";
export {
	BasePoint,
	Point,
	Region,
	SEARCHMAP_TILE_DIAGONAL,
	SEARCHMAP_TILE_HEIGHT,
	SEARCHMAP_TILE_WIDTH,
	SearchmapPoint,
	Size,
} from "./core/Region.js";
export { Resource } from "./core/Resource.js";
export { ResourceDesc } from "./core/ResourceDesc.js";
export {
	ResourceManager,
	RM_REPLACE_SAME_SOURCE,
	RM_SILENT,
	RM_USE_EMPTY_SOURCE,
} from "./core/ResourceManager.js";
export {
	ActorMgr,
	AnimationMgr,
	EffectMgr,
	ImporterBase,
	ItemMgr,
	SpellMgr,
	StoreMgr,
	WorldMapMgr,
} from "./core/ResourceMgr.js";
export { ResourceSource, typeExt } from "./core/ResourceSource.js";
export { decodeBase64, encodeBase64 } from "./core/Resources/base64.js";
export { MemoryFilesystem } from "./core/Resources/memory-fs.js";
export { ResourceBytes } from "./core/Resources/resource-bytes.js";
export {
	BCS_SYNONYM_MASK,
	EXT_BY_TYPE,
	extToType,
	TYPE_BY_EXT,
} from "./core/Resources/resource-types.js";
export {
	Color,
	ColorBlack,
	ColorBlue,
	ColorBlueDark,
	ColorCyan,
	ColorGray,
	ColorGreen,
	ColorGreenDark,
	ColorMagenta,
	ColorOrange,
	ColorRed,
	ColorViolet,
	ColorWhite,
	ColorYellow,
} from "./core/RGBAColor.js";
export {
	getInstance,
	MT19937_64,
	RAND,
	RandomFlip,
	RandomPoint,
	RNG,
	seedInstance,
} from "./core/RNG.js";
export { SaveGameAREExtractor } from "./core/SaveGameAREExtractor.js";
export {
	buildSpellTables,
	getSpellDistance,
	IE_SPL,
	NUM_SPELL_TYPES,
	PEF_LINE,
	SPL_FLAGS,
	SPLExtHeader,
	Spell,
	TAMING_OPCODES,
} from "./core/Spell.js";
export { BlitFlags, Sprite2D } from "./core/Sprite2D.js";
export { ByteWriter, writeFixed } from "./core/Streams/ByteWriter.js";
export {
	DataStream,
	GEM_CURRENT_POS,
	GEM_STREAM_END,
	GEM_STREAM_START,
	InvalidPos,
	StreamError,
} from "./core/Streams/DataStream.js";
export {
	decryptEncrypted,
	decryptIfEncrypted,
	GEM_ENCRYPTION_KEY,
	isEncrypted,
} from "./core/Streams/Encryption.js";
export { MemoryStream } from "./core/Streams/MemoryStream.js";
export { SlicedStream, sliceStream } from "./core/Streams/SlicedStream.js";
export { STRING_FLAGS, StringBlock, StringMgr } from "./core/StringMgr.js";
export {
	cstrEq,
	cstrEqCI,
	cstrHash,
	cstrHashCI,
	cstrLess,
	cstrLessCI,
	FixedSizeString,
	noTransform,
	stricmp,
	strncmp,
	strnicmp,
} from "./core/Strings/CString.js";
export {
	asRanges,
	count,
	explode,
	findFirstNotOf,
	findFirstOf,
	findLastNotOf,
	ltrim,
	rtrim,
	rtrimCopy,
	stringToLower,
	stringToUpper,
	substr,
	trimString,
	WHITESPACE,
} from "./core/Strings/String.js";
export {
	EncodingStruct,
	mbStringFromString,
	recodedStringFromString,
	stringFromASCII,
	stringFromEncodedData,
	stringFromEncodedView,
	stringFromTLK,
	stringFromUtf8,
	tlkStringFromString,
} from "./core/Strings/StringConversion.js";
export { StringMap } from "./core/Strings/StringMap.js";
export { StringView } from "./core/Strings/StringView.js";
export { utf8Stricmp } from "./core/Strings/UTF8Comparison.js";
export { EndsWithFilter, ExtFilter } from "./core/System/FileFilters.js";
export { isBigEndian, swabConst, swabs } from "./core/System/swab.js";
export {
	extractFileFromPath,
	fixPath,
	PathDelimiter,
	PathListSeparator,
	pathAppend,
	pathJoin,
	pathJoinExt,
	resolveFilePath,
} from "./core/System/VFS.js";
export { Tile } from "./core/Tile.js";
export { TypeID } from "./core/TypeID.js";
export {
	oneMinusSrcA,
	Pixel24Bit,
	PixelFormat,
	PixelFormatIterator,
	PixelIterator,
	RGBBlendingPipeline,
	SHADER,
	shaderAdditive,
	shaderBlend,
	shaderGreyscale,
	shaderSepia,
	shaderTint,
	srcRGBA,
	tintDst,
} from "./core/Video/Pixels.js";
export { Direction, decodeRLEData, findRLEPos, RLEIterator } from "./core/Video/RLE.js";
export {
	WMP_ENTRY,
	WMPAreaEntry,
	WMPAreaLink,
	WMPDirection,
	WorldMap,
	WorldMapArray,
} from "./core/WorldMap.js";
export { GA, IE } from "./includes/ie_stats.js";
export { PLUGIN, PLUGIN_BASE_VERSION, SClassID } from "./includes/SClassID.js";
export { GameFiles, openGame } from "./open-game.js";
export { parse2da, queryRow, Table2da } from "./plugins/2DAImporter/2DAImporter.js";
export {
	ACM_WHOLE_DECODE_SAMPLES,
	AcmReader,
	CHANNEL_SPLIT_SAMPLE_SIZE,
	decodeAcm,
	isAcmSound,
} from "./plugins/ACMReader/ACMReader.js";
export { loadBamFont } from "./plugins/BAMImporter/BAMFontManager.js";
export { Bam, parseBam, parseBamSync } from "./plugins/BAMImporter/BAMImporter.js";
export {
	BIF_ENTRY_INDEX_MASK,
	BifArchive,
	openBifArchive,
} from "./plugins/BIFImporter/BIFImporter.js";
export { BMPImporter, decodeBmp } from "./plugins/BMPImporter/BMPImporter.js";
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
	importDialog,
	parseDlg,
} from "./plugins/DLGImporter/DLGImporter.js";
export { IdsTable, parseIds } from "./plugins/IDSImporter/IDSImporter.js";
export { importItem } from "./plugins/ITMImporter/ITMImporter.js";
export {
	ChitinKey,
	KEY_BIF_INDEX_SHIFT,
	KEY_ENTRY_INDEX_MASK,
	normalizeResRef,
	parseChitinKey,
	splitLocator,
	splitResourceId,
} from "./plugins/KEYImporter/KEYImporter.js";
export { Mos, parseMos, parseMosSync } from "./plugins/MOSImporter/MOSImporter.js";
export { MUSImporter } from "./plugins/MUSImporter/MUSImporter.js";
export {
	CHANNEL_SPLIT_BUFFER_SIZE as OGG_CHANNEL_SPLIT_BUFFER_SIZE,
	isOggSound,
	OggReader,
	oggSoundInfo,
} from "./plugins/OGGReader/OGGReader.js";
export { GamePalette, parsePal } from "./plugins/PLTImporter/PLTImporter.js";
export {
	decodePng,
	encodePng,
	PNG_SIGNATURE,
	PngColorType,
	PngImporter,
	pngGetPalette,
	registerPngPlugin,
} from "./plugins/PNGImporter/PNGImporter.js";
export {
	decodePvrz,
	getBlockPixelMask,
	PVRZFormat,
	parsePvrz,
	setPvrzPageSource,
} from "./plugins/PVRZImporter/PVRZImporter.js";
export { parseSav, serializeSav } from "./plugins/SAVImporter/SAVImporter.js";
export { parseTis, Tis } from "./plugins/TISImporter/TISImporter.js";
export {
	parseTlk,
	TLK_FLAG_PRESENT,
	TLK_FLAG_SOUND,
	TLK_FLAG_WILD_SURROUND,
	TLKImporter,
	Tlk,
} from "./plugins/TLKImporter/TLKImporter.js";
export { parseWavHeader } from "./plugins/WAVReader/WAVReader.js";
export {
	buildWallPolygons,
	getTileMap,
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
} from "./plugins/WEDImporter/WEDImporter.js";
