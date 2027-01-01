// GemRB port metadata (generated)
// Upstream: core/Interface.h
// Purpose: Public JavaScript API over the portable GemRB subsystems.
// Readiness: 44% (partial)
// Priority: wave 5
// Ledger: docs/engine/ledger/port-manifest.json · docs/engine/port-files.md
// End GemRB port metadata

// @gemrb-js/engine — faithful 1:1 GemRB core port (docs/engine/remaining-parts-plan.md).
// Wave 0 foundations land here first; the tree mirrors gemrb/core + gemrb/plugins.
// SPDX-License-Identifier: GPL-2.0-or-later

export * from "@gemrb-js/formats";
// The readers of the game files are a package of their own; their names stay names of the engine.
export { ArchiveFilesystem } from "@gemrb-js/formats/core/Resources/archive-fs.js";
export * from "@gemrb-js/formats/core/Resources/contracts.js";
export {
	bootEngine,
	createGameDataServices,
	createResourceCache,
	createTlkStringCache,
	loadGameFonts,
} from "./boot.js";
export { ArchiveImporter } from "./core/ArchiveImporter.js";
export {
	ANI_PRI_BACKGROUND,
	AreaAnimation,
	AreaAnimationFlags,
	areaAnimStartFrame,
} from "./core/AreaAnimation.js";
export {
	Ambient,
	IE_AMBI_ENABLED,
	IE_AMBI_LOOPING,
	IE_AMBI_MAIN,
	IE_AMBI_NOSAVE,
	IE_AMBI_RANDOM,
} from "./core/Audio/Ambient.js";
export { AmbientMgr } from "./core/Audio/AmbientMgr.js";
export {
	AudioBackend,
	AudioBufferFormat,
	SoundBufferHandle,
	SoundSourceHandle,
	SoundStreamSourceHandle,
	STREAM_QUEUE_MIN_SIZE,
} from "./core/Audio/AudioBackend.js";
export { MusicLoop } from "./core/Audio/MusicLoop.js";
export { AudioPlayback, PlaybackHandle } from "./core/Audio/Playback.js";
export { SpatialMonitor } from "./core/Audio/SpatialMonitor.js";
export {
	AV_TYPE,
	avatarStance,
	avatarTablesFromUnhardcoded,
	findAvatarRow,
	parseAvatarTables,
} from "./core/Avatars.js";
export { Bitmap } from "./core/Bitmap.js";
export { RCCache } from "./core/Cache.js";
export { Calendar } from "./core/Calendar.js";
export {
	AnimCode,
	ArmorType,
	AV,
	AV_BUFFET_IMMUNITY,
	AV_NO_BODY_HEAT,
	AvatarStruct,
	CharAnimations,
	CycleOffset,
	CyclePrefix,
	getPaperdollImages,
	PaletteType,
	PSTCode,
	RangedType,
	Stance,
	StancePrefix,
	setupGlobalRGBModification,
	WeaponType,
} from "./core/CharAnimations.js";
export { rollAbilities as charGenRollAbilities } from "./core/CharGen.js";
export { CircularBuffer } from "./core/CircularBuffer.js";
export { damageRange, getCombatDetailsReport } from "./core/CombatDetails.js";
export {
	defaultTimeStruct,
	distance,
	EARelationResult,
	eaRelation,
	feet2Pixels,
	personalDistance,
	personalDistanceScriptables,
	personalLineDistance,
	ScriptableType,
	schedule,
	squaredDistance,
	squaredPersonalDistance,
	squaredPersonalDistanceScriptables,
	TimeStruct,
	withinAudibleRange,
	withinPersonalRange,
	withinRange,
} from "./core/Core.js";
export { DialogHandler } from "./core/DialogHandler.js";
export { DialogMgr } from "./core/DialogMgr.js";
export {
	DisplayMessage,
	FT,
	format,
	formatAction,
	formatName,
	formatNameString,
	formatSimple,
	formatValue,
	GUIColors,
} from "./core/DisplayMessage.js";
export {
	BNC,
	delayType,
	EFFECT_FLAGS,
	EffectQueue,
	FX_RESULT,
	IMM,
	isEquipped,
	isLive,
	isRemovable,
	MAX_EFFECTS,
	matchIds,
	needPrepare,
	RL,
	TimingType,
	triggeredEffect,
} from "./core/EffectQueue.js";
export { EnumArray, EnumIterator, enumIndex, formatAs } from "./core/EnumIndex.js";
export { Factory, FactoryObject } from "./core/Factory.js";
export {
	BAM_FLAGS,
	CELL_SIZE,
	FogDirection,
	FogMapData,
	FogPoint,
	FogRenderer,
	OPAQUE_FOG,
	TRANSPARENT_FOG,
} from "./core/FogRenderer.js";
export { FontManager } from "./core/FontManager.js";
export {
	BESTIARY_SIZE,
	ENP,
	Game,
	MAX_CRLEVEL,
	ProtagonistMode,
	RestChecks,
	SELECT_NORMAL,
	SELECT_QUIET,
	SELECT_REPLACE,
	SX,
} from "./core/Game.js";
export { GameData, SevenEyes, SpecialSpell, WS, WSB } from "./core/GameData.js";
export { GameScript, ScriptRuntime } from "./core/GameScript/GameScript.js";
export {
	canSee,
	diffCore,
	ENEMY_SEES_ORIGIN,
	GroupType,
	getGroup,
	getHappiness,
	getHPPercent,
	getNearestEnemyOf,
	getNearestOf,
	getReaction,
	hasItemCore,
	isInObjectRect,
	ORIGIN_SEES_ENEMY,
	overrideStatsIDS,
	removeStoreItem,
	resolveItemName,
	resolveSpellName,
	resolveSpellNameFromNumber,
	resolveSpellNumber,
	ScriptVariables,
	seeCore,
	storeHasItemCore,
} from "./core/GameScript/GSUtils.js";
export {
	getActorObject,
	getMyTarget,
	Matching,
	xthNearestDoor,
	xthNearestMyGroupOfType,
	xthNearestOf,
} from "./core/GameScript/Matching.js";
export { ParseBCS } from "./core/GameScript/ParseBCS.js";
export { ParseText } from "./core/GameScript/ParseText.js";
export { AC, DM, DSF, EscapeArea, MSO, RunAway, SC } from "./core/GameScript/ScriptFlags.js";
export { initializeIEScript } from "./core/GameScript/ScriptTables.js";
export { idAllegiance } from "./core/GameScript/StatTriggerLinks.js";
export { Targets } from "./core/GameScript/Targets.js";
export { DF_FREEZE_SCRIPTS, GlobalTimer } from "./core/GlobalTimer.js";
export { Button, ButtonFlags, ButtonImage, ButtonState } from "./core/GUI/Button.js";
export { Console, HistoryMaxSize } from "./core/GUI/Console.js";
export { Control, ControlAction, ControlType, INVALID_VALUE } from "./core/GUI/Control.js";
export {
	ControllerButton,
	controllerButtonState,
	EventMgr,
	EventType,
	FINGER_MAX,
	fingerDown,
	fingerState,
	GEM_KEY,
	GEM_MB,
	GEM_MOD,
	gemFunctionX,
	InputAxis,
	keyEventFromController,
	MOUSE_DRAG_RADIUS,
	modState,
	mouseButtonState,
	mouseDown,
	mouseEventFromController,
	mouseEventFromTouch,
	mousePos,
	numFingersDown,
	setModState,
} from "./core/GUI/EventMgr.js";
export {
	DF,
	GameControl,
	SCROLL_DOWN,
	SCROLL_LEFT,
	SCROLL_RIGHT,
	SCROLL_UP,
	ScreenFlags,
	SK,
	TargetMode,
} from "./core/GUI/GameControl.js";
export { ColorAnimation, ColorCycle, globalColorCycle } from "./core/GUI/GUIAnimation.js";
export {
	getControl,
	getControlRef,
	getGuiDictionary,
	getScriptingView,
	registerScriptableControl,
	registerScriptableWindow,
	setGuiDictionary,
	viewAddAlias,
} from "./core/GUI/GUIScriptInterface.js";
export { Label, LabelFlags } from "./core/GUI/Label.js";
export { MapControl, MapNoteState } from "./core/GUI/MapControl.js";
export { Progressbar } from "./core/GUI/Progressbar.js";
export { ScrollBar, ScrollBarImage } from "./core/GUI/ScrollBar.js";
export { ScrollView } from "./core/GUI/ScrollView.js";
export { Slider, SliderImage } from "./core/GUI/Slider.js";
export { COLOR_TYPE, TextArea, TextAreaFlags } from "./core/GUI/TextArea.js";
export { TextEdit, TextEditBG, TextEditFlags } from "./core/GUI/TextEdit.js";
export { GemMarkupParser, markupToPlainText, parseColor } from "./core/GUI/TextSystem/GemMarkup.js";
export { TextContainer } from "./core/GUI/TextSystem/TextContainer.js";
export { AutoresizeFlags, View, ViewFlags } from "./core/GUI/View.js";
export {
	ModalShadow,
	Window,
	WindowAction,
	WindowFlags,
	WindowPosition,
} from "./core/GUI/Window.js";
export { WindowManager } from "./core/GUI/WindowManager.js";
export { WorldMapControl } from "./core/GUI/WorldMapControl.js";
export {
	CF,
	CritterEntry,
	getDiffMode,
	IniSpawn,
	parsePointDef,
	SpawnEntry,
	VariableSpec,
	varHasContext,
} from "./core/IniSpawn.js";
export {
	AUTOPAUSE,
	applyEffect,
	applyEffectQueue,
	applyEffectQueueAt,
	applyEnhancedEditionDefaults,
	applyMaximumFrameRate,
	applySpell,
	applySpellPoint,
	applyTooltipDelay,
	askAndExit,
	attachGameControl,
	autopause,
	ControlStatus,
	canUseItemType,
	checkItemType,
	clearFeature,
	clearNextScript,
	closeCurrentContainer,
	closeCurrentStore,
	consumeControlFlag,
	consumeLoadGame,
	createTooltip,
	EventFlags,
	findSlot,
	gameLoop,
	getAmbientManager,
	getAnimationFPS,
	getArmorFailure,
	getArmorPenalty,
	getAudioDrv,
	getAudioPlayback,
	getAudioSettings,
	getAudioSpatialMonitor,
	getBeastsIni,
	getConfig,
	getCriticalMultiplier,
	getCriticalRange,
	getCurrentContainer,
	getCurrentStore,
	getCurrentWorldMap,
	getCutSceneRunner,
	getDeathVarFormat,
	getDictionary,
	getDisplayMessage,
	getDraggedItem,
	getEffect,
	getFirstSelectedActor,
	getFirstSelectedPC,
	getFogRenderer,
	getFont,
	getGame,
	getGameControl,
	getGlobalScript,
	getGroundCircle,
	getGuiScriptEngine,
	getIniResdata,
	getInventorySize,
	getItemTypeTable,
	getListFrom2DA,
	getListFrom2DAInternal,
	getMoviePlayer,
	getMusicLoop,
	getMusicMgr,
	getNextScript,
	getPalette16,
	getPalette32,
	getPalette256,
	getPartyIni,
	getPluginFlags,
	getProjectileServer,
	getQuestsIni,
	getQuitFlag,
	getRumour,
	getSaveGameIterator,
	getScrollCursorBam,
	getScrollCursorSprite,
	getShieldFailure,
	getShieldPenalty,
	getSlotTypes,
	getTLKEncoding,
	getToken,
	getTokenDictionary,
	getTooltipBackground,
	getTooltipFontResRef,
	getUseContainer,
	getVideoDriver,
	getWindowManager,
	getWorldMap,
	getWorldMapForArea,
	getWorldMapNames,
	handleEvents,
	handleFlags,
	handleGUIBehaviour,
	hasCurrentArea,
	hasFeature,
	hasFeedback,
	initAudio,
	initializeSearchPath,
	initVideo,
	isAvailable,
	isPlayingMovie,
	loadEncoding,
	loadPlugins,
	mainLoopFrame,
	playingMovie,
	playMovie,
	protectedExtension,
	QuitFlags,
	querySlot,
	querySlotEffects,
	querySlotFlags,
	querySlotID,
	querySlotResRef,
	querySlotTip,
	querySlotType,
	quitGame,
	registerInterfaceHotKeys,
	resetDictionaries,
	resetInterfaceHotKeys,
	resetLists,
	roll,
	STAT_CON,
	STAT_INT,
	sanitizeItem,
	savedExtension,
	setAmbientManager,
	setAudioDriver,
	setAudioPlayback,
	setAudioSettings,
	setAudioSpatialMonitor,
	setBeastsIni,
	setConfig,
	setCurrentContainer,
	setCurrentStore,
	setCutSceneMode,
	setCutSceneRunner,
	setDeathVarFormatFromFeature,
	setDisplayMessage,
	setFeature,
	setFeedbackLevel,
	setFogRenderer,
	setGame,
	setGameControl,
	setGameFeatures,
	setGetStringSeams,
	setGlobalScript,
	setGroundCircle,
	setGuiScriptEngine,
	setIniResdata,
	setItemTypeTable,
	setMasterScript,
	setPaletteRows,
	setPartyIni,
	setPluginFlag,
	setProjectileServer,
	setQuestsIni,
	setSaveGameIterator,
	setScrollCursorBam,
	setSpellCore,
	setTooltipBackground,
	setTooltipFontResRef,
	setupInputStatics,
	setupLoadGame,
	setWindowManager,
	setWorldMap,
	setWorldMapNames,
	throwException,
	toggleViewsEnabled,
	toggleViewsVisible,
	updateWorldMap,
} from "./core/Interface.js";
export {
	CoreInitializationException,
	CoreSettings,
	loadFromArgs,
	loadFromCFG,
	loadFromDictionary,
	loadFromStream,
	MAX_CD,
	sanityCheck,
} from "./core/InterfaceConfig.js";
export {
	ASI,
	CREItem,
	EQUIP,
	IE_INV_DEPLETABLE,
	IE_INV_ITEM,
	Inventory,
	ItemExtHeader,
	IW_NO_EQUIPPED,
	ieInventoryType,
	SLOT,
	SLOT_AUTOEQUIP,
	SLOT_EFFECT,
	SLOT_ONLYINVENTORY,
} from "./core/Inventory.js";
export { Journal, JournalSection } from "./core/Journal.js";
export { KeyMap, KeyMapFunction, keySetting } from "./core/KeyMap.js";
export { createLight, getLightPalette } from "./core/Light.js";
export { LRUCache } from "./core/LRUCache.js";
export {
	ADIRF,
	AnimationObjectType,
	AreaMap,
	MapDebugFlags,
	MapNote,
	selectObject,
} from "./core/Map.js";
export { MapMgr } from "./core/MapMgr.js";
export {
	EFX_PROFILE_DEFAULT,
	EFX_PROFILE_DUNGEON,
	EFX_PROFILE_OUTSIDE,
	EFX_PROFILE_REVERB_INVALID,
	EFX_REVERB,
	MapReverb,
} from "./core/MapReverb.js";
export {
	createMoviePlayer,
	IE_FONT_ALIGN_CENTER,
	IE_FONT_ALIGN_MIDDLE,
	MOVIE_PLAYER_PLUGINS,
	MoviePlayer,
	MoviePlayerControls,
	moviePlayerResourceDescs,
	moviePlayerTypeFor,
	movieRefExtension,
	registerMoviePlayerResource,
	SubtitleSet,
} from "./core/MoviePlayer.js";
export { OccupancyBitmap } from "./core/OccupancyBitmap.js";
export { makeEffectDesc, OpcodeRegistry } from "./core/OpcodeRegistry.js";
export { PalettedImageMgr } from "./core/PalettedImageMgr.js";
export { palettesFromImageRows, setupPaperdollPalette } from "./core/Paperdoll.js";
export {
	MAX_SPARK_COLOR,
	MAX_SPARK_PHASE,
	P_EMPTY,
	P_FADE,
	P_GROW,
	Particles,
	SP_PATH,
	SP_SPAWN,
	SP_TYPE,
	SPARK_COLOR,
} from "./core/Particles.js";
export { getSearchState } from "./core/PathFinder.js";
export { FindPathRequestPriority, FindPathRequestType } from "./core/PathFinderRequest.js";
export { PathFinderScheduler } from "./core/PathFinderScheduler.js";
export { PolymorphCache } from "./core/PolymorphCache.js";
export {
	ConeShape,
	PAF,
	PEF,
	ProHeights,
	Projectile,
	ProjectileExtension,
	ProjectileState,
	PSF,
	PTF,
	TravelData,
} from "./core/Projectile.js";
export { ProjectileMgr } from "./core/ProjectileMgr.js";
export { AP_RESCNT, ProjectileServer } from "./core/ProjectileServer.js";
export { createGameSources, ResourceBytes } from "./core/Resources/game-sources.js";
export { createTilesetLoader } from "./core/Resources/tilesets.js";
export { SaveGame } from "./core/SaveGame.js";
export { SaveGameMgr } from "./core/SaveGameMgr.js";
export {
	Actor,
	DamageFlags,
	DNJ,
	DR_IMMUNE,
	LR,
	MAX_FEATV,
	MAX_LEVEL,
	MAX_STATS,
	MAXIMUM_VALUES,
	MOD_TYPE,
	Modal,
	makeWildSurgeMods,
	OVERLAY_COUNT,
	PCF_NAMES,
	pcf_hitpoint,
	pcf_maxhitpoint,
	pcf_minhitpoint,
	pcf_morale,
	pcf_morale_break,
	pcf_sanctuary,
	pcf_stat,
	pcf_stat_cha,
	pcf_stat_con,
	pcf_stat_dex,
	pcf_stat_int,
	pcf_stat_str,
	pcf_stat_wis,
	raceID2Name,
	SAVING_THROWS,
	WEAPON,
	WSTC,
} from "./core/Scriptable/Actor.js";
export { ArmorClass, setBonusInternal, ToHitStats } from "./core/Scriptable/CombatInfo.js";
export {
	CONT_DISABLED,
	CONT_LOCKED,
	CONT_RESET,
	Container,
	IE_CONTAINER_PILE,
} from "./core/Scriptable/Container.js";
export {
	DOOR_BROKEN,
	DOOR_CANTCLOSE,
	DOOR_DETECTABLE,
	DOOR_FOUND,
	DOOR_HIDDEN,
	DOOR_KEY,
	DOOR_LINKED,
	DOOR_LOCKED,
	DOOR_OPEN,
	DOOR_RESET,
	DOOR_SECRET,
	DOOR_TRANSPARENT,
	Door,
} from "./core/Scriptable/Door.js";
export { Highlightable } from "./core/Scriptable/Highlightable.js";
export { InfoPoint } from "./core/Scriptable/InfoPoint.js";
export {
	IE_ANI,
	MAX_ANIMS,
	MAX_PATH_TRIES,
	Movable,
	MovementState,
} from "./core/Scriptable/Movable.js";
export { OverHeadMsg, OverHeadText } from "./core/Scriptable/OverHeadText.js";
export {
	ACT,
	Favourite,
	MAX_PORTRAIT_ICONS,
	ModalFeat,
	PCState,
	PCStatsStruct,
} from "./core/Scriptable/PCStatStruct.js";
export {
	AI_SCRIPT_LEVEL,
	CT,
	IF,
	INFO_DOOR,
	MAX_GROUND_ICON_DRAWN,
	MAX_SCRIPTS,
	MAX_TRAVELING_DISTANCE,
	PORTAL_CURSOR,
	PORTAL_TRAVEL,
	resetGlobalActorCounter,
	SCR,
	Scriptable,
	StoredObjects,
	TEF_PROCESSED_EFFECTS,
	TRAP,
	TRAVEL_PARTY,
	TRIGGER,
	TriggerEntry,
	XP,
} from "./core/Scriptable/Scriptable.js";
export { Selectable } from "./core/Scriptable/Selectable.js";
export { TileObject } from "./core/Scriptable/TileObject.js";
export {
	Parameter,
	ScriptEngine,
	ScriptingRef,
	ScriptingRefBase,
	scriptingRefCast,
} from "./core/ScriptEngine.js";
export {
	IE_VVC,
	IE_VVC_FACE,
	P_HOLD,
	P_NOTINITED,
	P_ONSET,
	P_RELEASE,
	ScriptedAnimation,
	setTranslucentShadows,
} from "./core/ScriptedAnimation.js";
export { DEFAULT_TERRAIN_FLAGS, PATH_MAP_FLAGS, parseSearchmap } from "./core/Searchmap.js";
export { SoundMgr } from "./core/SoundMgr.js";
export {
	CREKnownSpell,
	CREMemorizedSpell,
	CRESpellMemorization,
	getSpellType,
	HS_DEPLETE,
	IE_SPELL_TYPE_INNATE,
	IE_SPELL_TYPE_PRIEST,
	IE_SPELL_TYPE_SONG,
	IE_SPELL_TYPE_WIZARD,
	LS_ADDXP,
	LS_LEARN,
	LS_MEMO,
	LS_NOXP,
	LS_STATS,
	LSR_FAILED,
	LSR_FULL,
	LSR_INVALID,
	LSR_KNOWN,
	LSR_LEVEL,
	LSR_OK,
	LSR_STAT,
	MAX_SPELL_LEVEL,
	NUM_IWD2_SPELLTYPES,
	NUM_SPELLTYPES,
	Spellbook,
	SpellExtHeader,
} from "./core/Spellbook.js";
export { SpriteSheet } from "./core/SpriteSheet.js";
export { SrcMgr, SrcVector } from "./core/SrcMgr.js";
export {
	STOCure,
	STODrink,
	STOItem,
	Store,
	StoreActionFlags,
	StoreActionType,
	StoreType,
} from "./core/Store.js";
export { getRealPrice, SHOP_NOREPADJ } from "./core/StorePricing.js";
export { StoreSession, storeFromRecord } from "./core/StoreSession.js";
export { SymbolMgr } from "./core/SymbolMgr.js";
export { TABLE_NPOS, Table } from "./core/Table.js";
export { TileMap } from "./core/TileMap.js";
export { TileOverlay } from "./core/TileOverlay.js";
export { TileProperty, TileProps } from "./core/TileProps.js";
export { Timer } from "./core/Timer.js";
export {
	computeActorFootprint,
	TraversabilityCache,
} from "./core/TraversabilityCache.js";
export { parseVar, VAR_RECORD_SIZE } from "./core/VarFile.js";
export { VEFObject, VEFTypes } from "./core/VEFObject.js";
export { composeAreaView } from "./core/Video/AreaView.js";
export { RgbaSurface } from "./core/Video/RgbaSurface.js";
export {
	applyFlagsForColor,
	BufferFormat,
	setVideoDriver,
	Video,
	VideoBuffer,
	VideoDriver,
} from "./core/Video/Video.js";
export { AREVersion, CREVersion, GAMVersion } from "./core/versions.js";
export { OVERRIDE_BG2, OVERRIDE_BG2EE, OVERRIDE_SHARED } from "./data/override/index.js";
export {
	UNHARDCODED_BG2,
	UNHARDCODED_BG2EE,
	UNHARDCODED_SHARED,
} from "./data/unhardcoded/index.js";
export {
	actionQWeaponPressed,
	bindActionsWindow,
	setActionLevel,
	updateActionsWindow,
} from "./GUIScripts/ActionsWindow.js";
export { onLoad as charGenOnLoad } from "./GUIScripts/CharGen.js";
export {
	openCharGenSkillsOverview,
	resetCharGenSkillPicks,
} from "./GUIScripts/CharGen6.js";
export {
	backPress as charGenBackPress,
	cancelPress as charGenCancelPress,
	displayOverview as charGenDisplayOverview,
	nextPress as charGenNextPress,
	positionCharGenWin,
} from "./GUIScripts/CharGenCommon.js";
export {
	barFrames,
	barPlace,
	captionRef,
	placeOnPlank,
	sliderStep,
	textInset,
} from "./GUIScripts/ChuMeasures.js";
export {
	getCommonTables,
	loadCommonTables,
	resetCommonTables,
} from "./GUIScripts/CommonTables.js";
export {
	addScrollbarProxy,
	isGameGUIHidden,
	portraitPanePress,
	setGameGUIHidden,
	toggleGUIHidden,
} from "./GUIScripts/CommonWindow.js";
export {
	consoleScope,
	exec as execConsoleCommand,
	onLoad as initConsoleWindow,
	toggleConsole,
} from "./GUIScripts/Console.js";
export {
	bindContainer,
	CONTAINER_WINDOW_ID,
	CONTAINER_WINDOW_POS,
	closeContainerWindow,
	dropItemContainer,
	getContainerWindowState,
	openContainerWindow,
	redrawContainerWindow,
	setItemButton,
	takeItemContainer,
	updateContainerWindow,
} from "./GUIScripts/Container.js";
export {
	hasBGT,
	hasCA,
	hasHOW,
	hasMod,
	hasTOB,
	hasTOTL,
	hasTOTSC,
	hasTobEx,
	hasTutu,
	hasWideScreenMod,
	isAnyEE,
	isBG1,
	isBG1OrEE,
	isBG2,
	isBG2Demo,
	isBG2EE,
	isBG2OrEE,
	isBGEE,
	isBGT,
	isGemRBDemo,
	isHOW,
	isIWD,
	isIWD1,
	isIWD2,
	isIWDEE,
	isPST,
	isPSTEE,
	isTOB,
	MAX_PARTY_SIZE,
	maxPartySize,
	SV_HEIGHT,
	SV_WIDTH,
	usesBG2GUI,
} from "./GUIScripts/GameCheck.js";
export { setClass as charGenSetClass } from "./GUIScripts/GUICG2.js";
export { openSkillsWindow } from "./GUIScripts/GUICG6.js";
export { openCharGenSpellsWindow } from "./GUIScripts/GUICG7.js";
export { openRaceWindow } from "./GUIScripts/GUICG8.js";
export { openProfsWindow } from "./GUIScripts/GUICG9.js";
export { openRacialEnemyWindow } from "./GUIScripts/GUICG15.js";
export {
	createButton,
	createScrollbarTemplate,
	createTextArea,
	createView,
	deleteControl,
	reparentSubview,
	replaceSubview,
	setPos,
	ViewType,
} from "./GUIScripts/GUIClasses.js";
export {
	displayAC,
	getACStyleBonus,
	getClassRowName,
	getKitRowName,
	getRaceRowName,
	getWindowPack,
	setCurrentDateTokens,
	setGamedaysAndHourToken,
} from "./GUIScripts/GUICommon.js";
export {
	buttonDragDestHandler,
	buttonDragSourceHandler,
	closeTopWindow,
	createTopWinLoader,
	defaultWinPos,
	getSelectionChangeHandler,
	openInventoryWindowClick,
	openPSTDeathWindow,
	openWaitForDiscWindow,
	openWindowOnce,
	portraitButtonOnPress,
	portraitButtonOnShiftPress,
	selectionChanged,
	setSelectionChangeHandler,
	setTopWindow,
	snapPortraitWindow,
	toggleAlwaysRun,
	toggleWindow,
	topWindowClosed,
} from "./GUIScripts/GUICommonWindows.js";
export {
	closeInventoryWindow,
	initInventoryWindow,
	openInventoryWindow,
	refreshInventoryWindow,
	toggleInventoryWindow,
	updateInventoryWindow,
} from "./GUIScripts/GUIINV.js";
export {
	addUserEntry,
	deleteEntry,
	getGameTime as getJournalGameTime,
	initJournalWindow,
	nextChapterPress,
	openJournalWindow,
	prevChapterPress,
	saveEntry as saveJournalEntry,
	toggleJournalWindow,
	toggleOrderWindow,
	updateLogWindow,
} from "./GUIScripts/GUIJRNL.js";
export {
	bindLoadWindow,
	getQuickLoadSlot,
	openLoadWindow,
	quickLoadPressed,
} from "./GUIScripts/GUILOAD.js";
export {
	addNoteWindow,
	changeTooltip,
	getWorldMapControl,
	hasMapNotes,
	initMapWindow,
	initWorldMapWindow,
	mapC,
	mapE,
	mapN,
	mapNE,
	mapNW,
	mapS,
	mapSE,
	mapSW,
	mapW,
	openMapWindow,
	openTravelMapWindow,
	openTravelWindow,
	revealMap,
	showMap,
	toggleMapWindow,
} from "./GUIScripts/GUIMA.js";
export { moveToNewArea } from "./GUIScripts/GUIMACommon.js";
export { toggleSpellWindow } from "./GUIScripts/GUIMG.js";
export {
	creditsPress as movieCreditsPress,
	movieState,
	onLoad as initMovieWindow,
	playPress as playMoviePress,
} from "./GUIScripts/GUIMOVIE.js";
export {
	bindOptionsWindow,
	gameplayOptionDefaults,
	openAutopauseOptions,
	openCharacterSoundsWindow,
	openFeedbackOptions,
	openGameplayOptions,
	openOptionsWindow,
	openQuitMsgWindow,
	toggleOptionsWindow,
} from "./GUIScripts/GUIOPT.js";
export {
	addGemRBOptionsButton,
	addKeyControls,
	closeConfigWindow,
	groupINIKeys,
	guessControlType,
	openGemRBOptionsWindow,
	openGUIEnhancementsWindow,
	openINIConfigWindow,
	parseIniSections,
	prepareBlankWindow,
	prepareINIKeyList,
	SV_GAMEPATH,
	SV_INICONF,
} from "./GUIScripts/GUIOPTExtra.js";
export { isBindableKey, KEY_TABS, openKeyOptions } from "./GUIScripts/GUIOPTKeys.js";
export { togglePriestWindow } from "./GUIScripts/GUIPR.js";
export {
	bindRecordsWindow,
	openKitInfoWindow,
	openRecordsWindow,
	toggleRecordsWindow,
	updateActorDescription,
	updateRecordsWindow,
} from "./GUIScripts/GUIREC.js";
export {
	bindSaveWindow,
	openSaveWindow,
	quickSavePressed,
	saveLayout,
	saveTime,
} from "./GUIScripts/GUISAVE.js";
export {
	creditsPress as songsCreditsPress,
	donePress as songsDonePress,
	onLoad as initSongsWindow,
	playPress as playSongsPress,
	songsState,
} from "./GUIScripts/GUISONGS.js";
export {
	bindStoreDonateWindow,
	bindStoreHealWindow,
	bindStoreIdentifyWindow,
	bindStoreRumourWindow,
	bindStoreShoppingWindow,
	bindStoreStealWindow,
	closeStoreWindow,
	openStoreDonateWindow,
	openStoreHealWindow,
	openStoreIdentifyWindow,
	openStoreRentWindow,
	openStoreRumourWindow,
	openStoreShoppingWindow,
	openStoreStealWindow,
	openStoreWindow,
} from "./GUIScripts/GUISTORE.js";
export {
	CloseContinueWindow,
	DialogEnded,
	DialogStarted,
	GetContinueWindow,
	NextDialogState,
	OpenContinueMessageWindow,
	OpenDialogButton,
	OpenEndMessageWindow,
} from "./GUIScripts/GUIWORLD.js";
export {
	GUI_ENHANCEMENTS,
	onDropItemToPC,
	setInventoryRefreshHandler,
} from "./GUIScripts/InventoryCommon.js";
export { RES } from "./GUIScripts/ieRestype.js";
export { getLevelUpNews, openLevelUpWindow } from "./GUIScripts/LevelUp.js";
export { StartLoadScreen } from "./GUIScripts/LoadScreen.js";
export { getNextLevelExp } from "./GUIScripts/LUCommon.js";
export { setupProfsSelection } from "./GUIScripts/LUProfsSelection.js";
export { aiPress, bindMenuWindow, restPress } from "./GUIScripts/MenuWindow.js";
export {
	bindMessageWindow,
	GS,
	talkBackgroundNames,
	toggleMenuWindow,
} from "./GUIScripts/MessageWindow.js";
export { colorStatsFromPortrait, saveStats } from "./GUIScripts/PaperDoll.js";
export {
	openReformPartyWindow,
	removePlayer as removePartyPlayer,
	updateReformWindow,
} from "./GUIScripts/PartyReform.js";
export { bindPortraitWindow } from "./GUIScripts/PortraitWindow.js";
export { dressQuestion, questionText } from "./GUIScripts/QuestionBox.js";
export { getClassFlag, getMageSpells, learnPriestSpells } from "./GUIScripts/Spellbook.js";
export {
	endTextScreen,
	findTextRow,
	reactivateGame,
	replayTextScreen,
	startTextScreen,
	textScreenState,
	toggleAmbients,
} from "./GUIScripts/TextScreen.js";
export { DAMAGE } from "./includes/damages.js";
export { DS } from "./includes/defsounds.js";
export { UAW } from "./includes/ie_action.js";
export { IE_CURSOR } from "./includes/ie_cursors.js";
export { Feat } from "./includes/ie_feats.js";
export { OpcodeParams, PI } from "./includes/opcode_params.js";
export { OV } from "./includes/overlays.js";
export { HCStrings } from "./includes/strrefs.js";
export { VOODOO_DIALOG_RANGE, VOODOO_EXISTENCE_DELAY_DEFAULT } from "./includes/voodooconst.js";
export {
	AF_CRE_NOT_LOADED,
	ARE_VARIABLE_SIZE,
	AREA_TYPE,
	Are,
	actorCreBytes,
	MAX_RESCOUNT,
	parseAre,
	parseAreEntities,
	serializeAre,
} from "./plugins/AREImporter/AREFormat.js";
export { importArea } from "./plugins/AREImporter/AREImporter.js";
export {
	BIK_PLUGIN_ID,
	BIK_PLUGIN_NAME,
	BIK_RESOURCE_EXTENSION,
	BIKPlayer,
} from "./plugins/BIKPlayer/BIKPlayer.js";
export {
	CHU_CONTROL,
	CHUImporter,
	createWindowFromChu,
	parseChu,
} from "./plugins/CHUImporter/CHUImporter.js";
export { importCreature } from "./plugins/CREImporter/CREImporter.js";
export { buildFxOpcodes } from "./plugins/FXOpcodes/handlers.js";
export {
	installMazeData,
	mazeFromData,
	parseGam,
	parseGamControlStatus,
	parseGamNpcRoster,
	resolveSavedGameArea,
	serializeGam,
} from "./plugins/GAMImporter/GAMImporter.js";
export {
	applyNamedEffect,
	createPlayer,
	GTV,
	prepareSpontaneousCast,
	setAnimation,
	setBAM,
	setCreatureStat,
	setItemIcon,
	setSpellIcon,
	tableGetValue,
} from "./plugins/GUIScript/GUIScript.js";
export { hasOwnGuiScript, resolveGuiScriptModule } from "./plugins/GUIScript/ScriptModules.js";
export { buildIwdOpcodes } from "./plugins/IWDOpcodes/IWDOpcodes.js";
export { FrameResult, MVEPlayer } from "./plugins/MVEPlayer/MVEPlayer.js";
export { buildPstOpcodes } from "./plugins/PSTOpcodes/PSTOpcodes.js";
export { ChannelManager } from "./plugins/SDLAudio/ChannelManager.js";
export { RingBuffer } from "./plugins/SDLAudio/RingBuffer.js";
export {
	MixCallbackState,
	SDLAudioBackend,
	SDLSoundBufferHandle,
	SDLSoundSourceHandle,
	SDLSoundStreamSourceHandle,
} from "./plugins/SDLAudio/SDLAudio.js";
export {
	SDL20VideoDriver,
	SDLPixelFormatFromBufferFormat,
	SDLTextureVideoBuffer,
} from "./plugins/SDLVideo/SDL20Video.js";
export { SDLSurfaceSprite2D, SDLTextureSprite2D } from "./plugins/SDLVideo/SDLSurfaceSprite2D.js";
export { SDLVideoDriver } from "./plugins/SDLVideo/SDLVideo.js";
export {
	getVLCBackend,
	libvlcState,
	setVLCBackend,
	VLCPlayer,
} from "./plugins/VLCPlayer/VLCPlayer.js";
