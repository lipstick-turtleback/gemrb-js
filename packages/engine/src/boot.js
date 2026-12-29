// SPDX-License-Identifier: GPL-2.0-or-later
// Port addition: no upstream counterpart — the composition root that wires the ported
// engine to injected platform services (packages/engine-docs/mechanics/runtime/boot-order.md); GemRB's equivalent is
// the C++ main/Interface construction, which is a host concern here.
// Boot wiring — connects the ported GemRB engine to the platform proxies and the
// resource pipeline so the game can actually start (packages/engine-docs/mechanics/runtime/boot-order.md,
// docs/engine/platform-interface.md). The engine stays platform-free: this module
// receives injected services (filesystem/compression/video/audio/input/time/ui) and
// assembles a bootable engine. Audio is wired end to end (AudioBackend + the preset/SFX
// tables) and the movie path exists (MoviePlayer + MVE decoder), each behind the host's
// own seam: a host that supplies neither still boots, headless. (r1683 W10-SVC-22: this
// header still said movies were skipped and audio was a no-op proxy.)
//
// Central bridge: GemRB importers are synchronous, file reads are async. boot makes a
// resource readable on demand (the engine's sync loader blocks on that one read), so the
// engine keeps upstream's lazy read path (ResourceManager.cpp:166) — there is no
// prefetch cache in the resource path (rule 11; wave-7 audit — the old header text here
// still described one).
// SPDX-License-Identifier: GPL-2.0-or-later

import {
	AudioPreset,
	AudioSettings,
	getChannelByName,
	SFXChannel,
} from "@gemrb-js/formats/core/Audio/AudioSettings.js";
import { DebugMode, inDebugMode, setDebugMode } from "@gemrb-js/formats/core/Debug.js";
import { GEM_ERROR } from "@gemrb-js/formats/core/errors.js";
import { BitOp, GFFlags, TIMEOFDAY, timeOfDay } from "@gemrb-js/formats/core/globals.js";
import { ieStrRef, isStar, resRefEquals, statArray } from "@gemrb-js/formats/core/ie_types.js";
import { LogLevel } from "@gemrb-js/formats/core/Logging/Logger.js";
import {
	addGemRBLog,
	log as Log,
	removeLogWriter,
	setConsoleWindowLogLevel,
} from "@gemrb-js/formats/core/Logging/Logging.js";
import {
	LOG_LEVEL,
	logTo,
	mainLogger,
	parseLogLevel,
	routeGemRBLog,
} from "@gemrb-js/formats/core/Logging/MainLogger.js";
import { Point, Region, Size } from "@gemrb-js/formats/core/Region.js";
import { ItemMgr } from "@gemrb-js/formats/core/ResourceMgr.js";
import { extToType } from "@gemrb-js/formats/core/Resources/resource-types.js";
import {
	Color,
	ColorCyan,
	ColorGreen,
	ColorMagenta,
	ColorRed,
	ColorWhite,
	ColorYellow,
} from "@gemrb-js/formats/core/RGBAColor.js";
import { RAND, RandomFlip } from "@gemrb-js/formats/core/RNG.js";
import { SaveGameAREExtractor } from "@gemrb-js/formats/core/SaveGameAREExtractor.js";
import {
	buildSpellTables,
	resolveSpellNameFromNumber,
	resolveSpellNumber,
} from "@gemrb-js/formats/core/Spell.js";
import { GEM_STREAM_START } from "@gemrb-js/formats/core/Streams/DataStream.js";
import {
	CachePath,
	cacheDirectory,
	setCachePath,
} from "@gemrb-js/formats/core/Streams/FileCache.js";
import { FileStream } from "@gemrb-js/formats/core/Streams/FileStream.js";
import { MemoryStream } from "@gemrb-js/formats/core/Streams/MemoryStream.js";
import { STRING_FLAGS } from "@gemrb-js/formats/core/StringMgr.js";
import {
	appendFileSync,
	pathJoin,
	setVFSConfig,
	writeFileSync,
} from "@gemrb-js/formats/core/System/VFS.js";
import { AcmReader, isAcmSound } from "@gemrb-js/formats/plugins/ACMReader/ACMReader.js";
import { MUSImporter } from "@gemrb-js/formats/plugins/MUSImporter/MUSImporter.js";
import {
	isOggSound,
	OggReader,
	oggSoundInfo,
} from "@gemrb-js/formats/plugins/OGGReader/OGGReader.js";
import { parseWavHeader, WavPcmReader } from "@gemrb-js/formats/plugins/WAVReader/WAVReader.js";
import { AreaFilms } from "./core/AreaFilm.js";
import { AmbientMgr } from "./core/Audio/AmbientMgr.js";
import { AudioBackend, STREAM_QUEUE_MIN_SIZE } from "./core/Audio/AudioBackend.js";
import { MusicLoop } from "./core/Audio/MusicLoop.js";
import { AudioPlayback } from "./core/Audio/Playback.js";
import { SpatialMonitor } from "./core/Audio/SpatialMonitor.js";
import { avatarTablesFromUnhardcoded, findAvatarRow } from "./core/Avatars.js";
import { Calendar } from "./core/Calendar.js";
import { campaignNames, readCampaign } from "./core/Campaign.js";
import { AvatarStruct, CharAnimations } from "./core/CharAnimations.js";
import {
	classNamesFor,
	correctPaladinTurning,
	finishChargen,
	getClabForKitRow,
	getClassProgress,
	getIWD2KitIndex,
	ISCLASS,
	initActorTables,
	isClassFromName,
	loadClassSkills,
	STAT_CON_HP_NORMAL,
	STAT_CON_HP_WARRIOR,
} from "./core/CharGen.js";
import { damageRange, getCombatDetailsReport } from "./core/CombatDetails.js";
import {
	bg2TimeStruct,
	personalDistanceScriptables,
	ScriptableType,
	TimeStruct,
	withinPersonalRange,
} from "./core/Core.js";
import { DialogHandler } from "./core/DialogHandler.js";
import { DisplayMessage, FT, GUIColors, StrRefs } from "./core/DisplayMessage.js";
import { canDualClass, dualClass } from "./core/DualClass.js";
import { EffectQueue, FX_RESULT } from "./core/EffectQueue.js";
import { FogRenderer } from "./core/FogRenderer.js";
import { EF_SELECTION, Game, JP_INITPOS, RestChecks } from "./core/Game.js";
import { GameData, translateStat } from "./core/GameData.js";
import { actionLinksBatch } from "./core/GameScript/ActionLinks.js";
import {
	displayStringCore,
	getSpellDistance,
	displayStringCoreVC as gsDisplayStringCoreVC,
	storeCountItems as gsStoreCountItems,
	moveBetweenAreasCore,
	moveItemCore,
	seeCore,
} from "./core/GameScript/GSUtils.js";
import { ParseBCS } from "./core/GameScript/ParseBCS.js";
import { DSF } from "./core/GameScript/ScriptFlags.js";
import { initializeIEScript } from "./core/GameScript/ScriptTables.js";
import { partyHasItemCore } from "./core/GameScript/StatTriggerLinks.js";
import { GlobalTimer } from "./core/GlobalTimer.js";
import { EventMgr } from "./core/GUI/EventMgr.js";
import {
	GameControl,
	getFormation as getFormationFromTable,
	ScreenFlags,
} from "./core/GUI/GameControl.js";
import { DF_FREEZE_SCRIPTS } from "./core/GUI/GameControlDefs.js";
import {
	getScriptingView,
	getWindow as getScriptWindow,
	PY_NONE_AS_INT,
	setGuiDictionary,
} from "./core/GUI/GUIScriptInterface.js";
import { Label } from "./core/GUI/Label.js";
import { TextArea } from "./core/GUI/TextArea.js";
import { TooltipBackground } from "./core/GUI/Tooltip.js";
import { View } from "./core/GUI/View.js";
import {
	AUTOPAUSE,
	addLoadedFont,
	addOnFolders,
	applyEnhancedEditionDefaults,
	applyMaximumFrameRate,
	applyTooltipDelay,
	askAndExit,
	attachGameControl,
	canMoveItem,
	compressSave,
	createSpellCore,
	createTooltip,
	currentConfigText,
	cursorAt,
	destroyInterface,
	disableMusicPlaylist,
	EventFlags,
	gameLoop,
	getAmbientManager,
	getAudioPlayback,
	getAudioSettings,
	getAudioSpatialMonitor,
	getBeastsIni,
	getButtonFont,
	getCurrentWorldMap,
	getCursorSprite,
	getDictionary,
	getDraggedItem,
	getEdgeScrollSpeed,
	getFogRenderer,
	getFont,
	getGlobalScript,
	getINIConfig,
	getMaximumAbility,
	getMoviePlayer as getMoviePlayerRef,
	getMusicLoop,
	getMusicMgr,
	getMusicPlaylist,
	getPalette16,
	getPalette32,
	getPalette256,
	getQuitFlag,
	getResourceDirectory,
	getScrollCursorSprite,
	getScrollFrameMs,
	getTextFont,
	getTLKEncoding,
	getTokenDictionary,
	getVideoDriver,
	getWindowManager,
	getWorldMap,
	getWorldMapForArea,
	getWorldMapNames,
	handleEvents,
	handleFlags,
	handleGUIBehaviour,
	hasFeedback,
	ItemTypeTable,
	initAudioDriver,
	initAudioMusicList,
	initAudioMusicManager,
	initAudioResdata,
	initAudioSoundChannels,
	initializeVarsWithINI,
	initVideo,
	applyEffect as interfaceApplyEffect,
	applyEffectQueueAt as interfaceApplyEffectQueueAt,
	applySpell as interfaceApplySpell,
	applySpellPoint as interfaceApplySpellPoint,
	autopause as interfaceAutopause,
	canUseItemType as interfaceCanUseItemType,
	checkItemType as interfaceCheckItemType,
	clearNextScript as interfaceClearNextScript,
	closeCurrentContainer as interfaceCloseCurrentContainer,
	closeCurrentStore as interfaceCloseCurrentStore,
	findSlot as interfaceFindSlot,
	getAnimationFPS as interfaceGetAnimationFPS,
	getAudioDrv as interfaceGetAudioDrv,
	getCurrentContainer as interfaceGetCurrentContainer,
	getCurrentStore as interfaceGetCurrentStore,
	getCutSceneRunner as interfaceGetCutSceneRunner,
	getEffect as interfaceGetEffect,
	getGame as interfaceGetGame,
	getGameControl as interfaceGetGameControl,
	getItemTypeTable as interfaceGetItemTypeTable,
	getListFrom2DA as interfaceGetListFrom2DA,
	getMouseScrollSpeed as interfaceGetMouseScrollSpeed,
	getResRefFrom2DA as interfaceGetResRefFrom2DA,
	getRumour as interfaceGetRumour,
	getString as interfaceGetString,
	getToken as interfaceGetToken,
	getUseContainer as interfaceGetUseContainer,
	hasFeature as interfaceHasFeature,
	isFreezed as interfaceIsFreezed,
	loadProgress as interfaceLoadProgress,
	playMovie as interfacePlayMovie,
	querySlot as interfaceQuerySlot,
	querySlotEffects as interfaceQuerySlotEffects,
	querySlotFlags as interfaceQuerySlotFlags,
	querySlotType as interfaceQuerySlotType,
	registerInterfaceHotKeys as interfaceRegisterHotKeys,
	resetActionBar as interfaceResetActionBar,
	roll as interfaceRoll,
	setCurrentContainer as interfaceSetCurrentContainer,
	setCurrentStore as interfaceSetCurrentStore,
	setCutSceneMode as interfaceSetCutSceneMode,
	setCutSceneRunner as interfaceSetCutSceneRunner,
	setNextScript as interfaceSetNextScript,
	setPause as interfaceSetPause,
	togglePause as interfaceTogglePause,
	updateString as interfaceUpdateString,
	updateWorldMap as interfaceUpdateWorldMap,
	isPlayingMovie,
	loadEncoding,
	loadFonts,
	loadGemRBFeatures,
	loadGemRBINIScalars,
	loadInitialValues,
	loadSprites,
	mainLoopFrame,
	mouseScrollSpeed,
	PauseFlags,
	PauseState,
	playMovieBinding,
	QuitFlags,
	quitGame,
	readItemServices,
	readSoundChannelsTable,
	resetDictionaries,
	saveConfig,
	savedExtension,
	setAmbientManager,
	setAudioDriver,
	setAudioPlayback,
	setAudioSettings,
	setAudioSpatialMonitor,
	setBeastsIni,
	setConfig,
	setDeathVarFormatFromFeature,
	setDisplayMessage,
	setEventFlag,
	setFeature,
	setFeedbackLevel,
	setFogRenderer,
	setFontConfigResRefs,
	setGame,
	setGameControl,
	setGameFeatures,
	setGetStringSeams,
	setGlobalScript,
	setGuiScriptEngine,
	setItemTypeTable,
	setMasterScript,
	setMusicLoop,
	setMusicMgr,
	setPaletteRows,
	setPartyIni,
	setProjectileServer,
	setQuestsIni,
	setQuitFlag,
	setSaveGameIterator,
	setScrollCursorBam,
	setSpellCore,
	setStrrefHandle,
	setTimerClock,
	setTooltipBackground,
	setTooltipFontResRef,
	setupInputStatics,
	setupLoadGame,
	setWindowManager,
	setWorldMap,
	setWorldMapNames,
	startGameControl,
	summonCreature,
	swapoutArea,
	throwException,
	timerCount,
	toggleViewsEnabled,
	updateMasterScript,
	updateTimers,
	writeCharacter,
	writeGame,
	writeWorldMap,
} from "./core/Interface.js";
import { CoreSettings, GEMRB_STRING, GEMRB_VERSION } from "./core/InterfaceConfig.js";
import {
	ASI,
	CREItem,
	IE_INV_ITEM,
	Inventory,
	IW_NO_EQUIPPED,
	ieInventoryType,
	SLOT,
	SLOT_EFFECT,
} from "./core/Inventory.js";
import { KEY_SETTING, KeyMap, keySetting } from "./core/KeyMap.js";
import { canLevelUp, dualClassInfo, levelUpActor, prepareLevelUpActor } from "./core/LevelUp.js";
import { EFX_PROFILE_REVERB_INVALID, MapReverb } from "./core/MapReverb.js";
import { OpcodeRegistry } from "./core/OpcodeRegistry.js";
import { palettesFromImageRows } from "./core/Paperdoll.js";
import { PathFinderScheduler } from "./core/PathFinderScheduler.js";
import { Projectile, ProjectileExtension } from "./core/Projectile.js";
import { ProjectileServer } from "./core/ProjectileServer.js";
import { createGameSources } from "./core/Resources/game-sources.js";
import { decodeTileset } from "./core/Resources/tilesets.js";
import { canSave, doSaveGame, SaveGameIterator } from "./core/SaveGameIterator.js";
import {
	Actor,
	applyAvatarTables,
	applyDamageTable,
	applyMaximumValues,
	babClassMap,
	CFGCache,
	csound,
	featMax,
	featStats,
	iwd2HitTable,
	loadActionButtonTables,
	loadOverlayTables,
	loadWMLevelMods,
	MAX_STATS,
	raceID2Name,
	readModalStates,
	skillStatsTable,
	stat2SkillMap,
	updateActorConfig,
	Verbal,
	vcMap,
} from "./core/Scriptable/Actor.js";
import { CONT_DISABLED } from "./core/Scriptable/Container.js";
import { FIRST_FILE_STATE, ModalFeat, stateGlyph } from "./core/Scriptable/PCStatStruct.js";
import { SCR, TRAP, TRIGGER, TriggerEntry } from "./core/Scriptable/Scriptable.js";
import { ScriptEngine } from "./core/ScriptEngine.js";
import { ScriptedAnimation } from "./core/ScriptedAnimation.js";
import { Spellbook } from "./core/Spellbook.js";
import { StoreSession, storeFromRecord } from "./core/StoreSession.js";
import { Table } from "./core/Table.js";
import { TileMap } from "./core/TileMap.js";
import { TileOverlay } from "./core/TileOverlay.js";
import { loadAreaSearchmap } from "./core/Video/AreaView.js";
import { setVideoDriver, VideoDriver } from "./core/Video/Video.js";
import { GAMVersion } from "./core/versions.js";
import {
	IWDEE_GUI_ART_SCALE,
	PSTEE_GUI_ART_SCALE,
	UNHARDCODED_BG1,
	UNHARDCODED_BG2,
	UNHARDCODED_BG2EE,
	UNHARDCODED_BGEE,
	UNHARDCODED_HOW,
	UNHARDCODED_IWD,
	UNHARDCODED_IWD2,
	UNHARDCODED_IWDEE,
	UNHARDCODED_PST,
	UNHARDCODED_PSTEE,
	UNHARDCODED_SHARED,
} from "./data/unhardcoded/index.js";
import * as ActionsWindowGui from "./GUIScripts/ActionsWindow.js";
import * as AutodetectBg2Gui from "./GUIScripts/Autodetect.js";
import { isBg2Demo } from "./GUIScripts/Autodetect.js";
import { loadFileDict } from "./GUIScripts/AutodetectCommon.js";
import * as AutodetectBg1Gui from "./GUIScripts/bg1/Autodetect.js";
import * as CharGenGui from "./GUIScripts/CharGen.js";
import * as CharGen2Gui from "./GUIScripts/CharGen2.js";
import * as CharGen3Gui from "./GUIScripts/CharGen3.js";
import * as CharGen4Gui from "./GUIScripts/CharGen4.js";
import * as CharGen5Gui from "./GUIScripts/CharGen5.js";
import * as CharGen6Gui from "./GUIScripts/CharGen6.js";
import * as CharGen7Gui from "./GUIScripts/CharGen7.js";
import * as CharGen8Gui from "./GUIScripts/CharGen8.js";
import * as CharGen9Gui from "./GUIScripts/CharGen9.js";
import * as CharGenEndGui from "./GUIScripts/CharGenEnd.js";
import * as ClockGui from "./GUIScripts/Clock.js";
import { loadCommonTables } from "./GUIScripts/CommonTables.js";
import * as CommonWindowGui from "./GUIScripts/CommonWindow.js";
import { portraitPanePress, toggleGUIHidden } from "./GUIScripts/CommonWindow.js";
import * as ConsoleGui from "./GUIScripts/Console.js";
import * as ContainerGui from "./GUIScripts/Container.js";
import * as DemoEndGui from "./GUIScripts/DemoEnd.js";
import * as DevSetupGui from "./GUIScripts/DevSetup.js";
import * as DevStartGui from "./GUIScripts/DevStart.js";
import { dumpUnusableItems, grantDualClassSpells } from "./GUIScripts/DualClass.js";
import * as AutodetectDemoGui from "./GUIScripts/demo/Autodetect.js";
import * as ExportFileGui from "./GUIScripts/ExportFile.js";
import { fixRaceTable } from "./GUIScripts/FixRaceTable.js";
import * as GameGui from "./GUIScripts/Game.js";
import {
	isTOB as gameCheckIsTOB,
	hasHOW,
	hasTOB,
	isAnyEE,
	isBG1,
	isBG1OrEE,
	isBG2,
	isBG2EE,
	isBG2OrEE,
	isBGEE,
	isGemRBDemo,
	isHOW,
	isIWD,
	isIWD1,
	isIWD2,
	isPST,
	isPSTEE,
} from "./GUIScripts/GameCheck.js";
import * as GUICG1Gui from "./GUIScripts/GUICG1.js";
import * as GUICG2Gui from "./GUIScripts/GUICG2.js";
import * as GUICG3Gui from "./GUIScripts/GUICG3.js";
import * as GUICG4Gui from "./GUIScripts/GUICG4.js";
import * as GUICG5Gui from "./GUIScripts/GUICG5.js";
import * as GUICG6Gui from "./GUIScripts/GUICG6.js";
import * as GUICG7Gui from "./GUIScripts/GUICG7.js";
import * as GUICG8Gui from "./GUIScripts/GUICG8.js";
import * as GUICG9Gui from "./GUIScripts/GUICG9.js";
import * as GUICG10Gui from "./GUIScripts/GUICG10.js";
import * as GUICG13Gui from "./GUIScripts/GUICG13.js";
import * as GUICG15Gui from "./GUIScripts/GUICG15.js";
import * as GUICG19Gui from "./GUIScripts/GUICG19.js";
import * as GUICG22Gui from "./GUIScripts/GUICG22.js";
import * as GUICG23Gui from "./GUIScripts/GUICG23.js";
import * as GUICG24Gui from "./GUIScripts/GUICG24.js";
import { createScrollbarTemplate } from "./GUIScripts/GUIClasses.js";
import * as GUICommonGui from "./GUIScripts/GUICommon.js";
import * as GUICommonWindowsGui from "./GUIScripts/GUICommonWindows.js";
import * as GUIINVGui from "./GUIScripts/GUIINV.js";
import * as GUIJRNLGui from "./GUIScripts/GUIJRNL.js";
import * as GUILOADGui from "./GUIScripts/GUILOAD.js";
import * as GUIMAGui from "./GUIScripts/GUIMA.js";
import * as GUIMGGui from "./GUIScripts/GUIMG.js";
import * as GUIMOVIEGui from "./GUIScripts/GUIMOVIE.js";
import * as GUIOPTGui from "./GUIScripts/GUIOPT.js";
import * as GUIPortraitCommonGui from "./GUIScripts/GUIPortraitCommon.js";
import * as GUIPRGui from "./GUIScripts/GUIPR.js";
import * as GUIRECGui from "./GUIScripts/GUIREC.js";
import { defaultBiographyRef } from "./GUIScripts/GUIRECCommon.js";
import * as GUISAVEGui from "./GUIScripts/GUISAVE.js";
import { quickSavePressed } from "./GUIScripts/GUISAVE.js";
import * as GUISONGSGui from "./GUIScripts/GUISONGS.js";
import * as GUISTOREGui from "./GUIScripts/GUISTORE.js";
import * as GUIWORLDGui from "./GUIScripts/GUIWORLD.js";
import * as ImportFileGui from "./GUIScripts/ImportFile.js";
import * as ImportGameGui from "./GUIScripts/ImportGame.js";
import { onDropItemToPC as inventoryCommonOnDropItemToPC } from "./GUIScripts/InventoryCommon.js";
import * as AutodetectIwdGui from "./GUIScripts/iwd/Autodetect.js";
import * as AlignmentIwd2Gui from "./GUIScripts/iwd2/Alignment.js";
import * as AppearanceIwd2Gui from "./GUIScripts/iwd2/Appearance.js";
import * as AutodetectIwd2Gui from "./GUIScripts/iwd2/Autodetect.js";
import * as CharGenIwd2Gui from "./GUIScripts/iwd2/CharGen.js";
import * as CharGen2Iwd2Gui from "./GUIScripts/iwd2/CharGen2.js";
import * as CharGen3Iwd2Gui from "./GUIScripts/iwd2/CharGen3.js";
import * as CharGen4Iwd2Gui from "./GUIScripts/iwd2/CharGen4.js";
import * as CharGen5Iwd2Gui from "./GUIScripts/iwd2/CharGen5.js";
import * as CharGen6Iwd2Gui from "./GUIScripts/iwd2/CharGen6.js";
import * as CharGen7Iwd2Gui from "./GUIScripts/iwd2/CharGen7.js";
import * as CharGen8Iwd2Gui from "./GUIScripts/iwd2/CharGen8.js";
import * as CharGen9Iwd2Gui from "./GUIScripts/iwd2/CharGen9.js";
import * as CharOverviewIwd2Gui from "./GUIScripts/iwd2/CharOverview.js";
import * as ClassIwd2Gui from "./GUIScripts/iwd2/Class.js";
import * as CSoundIwd2Gui from "./GUIScripts/iwd2/CSound.js";
import * as FeatsIwd2Gui from "./GUIScripts/iwd2/Feats.js";
import * as GameIwd2Gui from "./GUIScripts/iwd2/Game.js";
import * as GenderIwd2Gui from "./GUIScripts/iwd2/Gender.js";
import * as GUIINVIwd2Gui from "./GUIScripts/iwd2/GUIINV.js";
import * as GUIJRNLIwd2Gui from "./GUIScripts/iwd2/GUIJRNL.js";
import * as GUILOADIwd2Gui from "./GUIScripts/iwd2/GUILOAD.js";
import * as GUIRECIwd2Gui from "./GUIScripts/iwd2/GUIREC.js";
import * as GUISPLIwd2Gui from "./GUIScripts/iwd2/GUISPL.js";
import * as GUIWORLDIwd2Gui from "./GUIScripts/iwd2/GUIWORLD.js";
import * as ImportFileIwd2Gui from "./GUIScripts/iwd2/ImportFile.js";
import * as LoadScreenIwd2Gui from "./GUIScripts/iwd2/LoadScreen.js";
import * as MessageWindowIwd2Gui from "./GUIScripts/iwd2/MessageWindow.js";
import * as NameIwd2Gui from "./GUIScripts/iwd2/Name.js";
import * as OptionsIwd2Gui from "./GUIScripts/iwd2/Options.js";
import * as QuitGameIwd2Gui from "./GUIScripts/iwd2/QuitGame.js";
import * as RaceIwd2Gui from "./GUIScripts/iwd2/Race.js";
import * as SkillsIwd2Gui from "./GUIScripts/iwd2/Skills.js";
import * as SongsIwd2Gui from "./GUIScripts/iwd2/Songs.js";
import * as SPPartyIwd2Gui from "./GUIScripts/iwd2/SPParty.js";
import * as SPParty2Iwd2Gui from "./GUIScripts/iwd2/SPParty2.js";
import * as SPPartyFormationIwd2Gui from "./GUIScripts/iwd2/SPPartyFormation.js";
import * as SpellsIwd2Gui from "./GUIScripts/iwd2/Spells.js";
import * as StartIwd2Gui from "./GUIScripts/iwd2/Start.js";
import * as SubRacesIwd2Gui from "./GUIScripts/iwd2/SubRaces.js";
import { levelUpServices } from "./GUIScripts/LevelUp.js";
import * as LoadScreenGui from "./GUIScripts/LoadScreen.js";
import * as LUCommonGui from "./GUIScripts/LUCommon.js";
import { saveDualClassProfs } from "./GUIScripts/LUProfsSelection.js";
import * as MenuWindowGui from "./GUIScripts/MenuWindow.js";
import * as MessageWindowGui from "./GUIScripts/MessageWindow.js";
import * as PartyReformGui from "./GUIScripts/PartyReform.js";
import * as PortraitWindowGui from "./GUIScripts/PortraitWindow.js";
import * as AutodetectPstGui from "./GUIScripts/pst/Autodetect.js";
import * as ClockPstGui from "./GUIScripts/pst/Clock.js";
import * as FloatMenuWindowPstGui from "./GUIScripts/pst/FloatMenuWindow.js";
import * as GamePstGui from "./GUIScripts/pst/Game.js";
import * as GuiInvPstGui from "./GUIScripts/pst/GUIINV.js";
import * as GuiJrnlPstGui from "./GUIScripts/pst/GUIJRNL.js";
import * as GuiLoadPstGui from "./GUIScripts/pst/GUILOAD.js";
import * as GuiMaPstGui from "./GUIScripts/pst/GUIMA.js";
import * as GuiMgPstGui from "./GUIScripts/pst/GUIMG.js";
import * as GuiOptPstGui from "./GUIScripts/pst/GUIOPT.js";
import * as GuiPrPstGui from "./GUIScripts/pst/GUIPR.js";
import * as GuiRecPstGui from "./GUIScripts/pst/GUIREC.js";
import * as GuiSavePstGui from "./GUIScripts/pst/GUISAVE.js";
import * as GuiWorldPstGui from "./GUIScripts/pst/GUIWORLD.js";
import * as LoadScreenPstGui from "./GUIScripts/pst/LoadScreen.js";
import * as MazePstGui from "./GUIScripts/pst/Maze.js";
import * as MessageWindowPstGui from "./GUIScripts/pst/MessageWindow.js";
import * as NewLifePstGui from "./GUIScripts/pst/NewLife.js";
import * as PortraitWindowPstGui from "./GUIScripts/pst/PortraitWindow.js";
import * as QuitGamePstGui from "./GUIScripts/pst/QuitGame.js";
import * as StartPstGui from "./GUIScripts/pst/Start.js";
import * as QuitGameGui from "./GUIScripts/QuitGame.js";
import * as StartGui from "./GUIScripts/Start.js";
import * as Start2Gui from "./GUIScripts/Start2.js";
import * as StartOptGui from "./GUIScripts/StartOpt.js";
import * as TextScreenGui from "./GUIScripts/TextScreen.js";
import * as AutodetectTestGui from "./GUIScripts/test/Autodetect.js";
import { Feat } from "./includes/ie_feats.js";
import { getCreatureStat, getItemDict } from "./plugins/GUIScript/GUIScript.js";
import { NullSound } from "./plugins/NullSound/NullSound.js";
import { SDLAudioBackend } from "./plugins/SDLAudio/SDLAudio.js";

const { GS } = MessageWindowGui;
// GUIScript modules Interface::HandleEvents calls by name (RunFunction). Only the
// loop-driven ones land here; the rest reach the host via guiHooks/binding seams.
const GUI_SCRIPT_MODULES = Object.freeze({
	// Interface.cpp:859–860 runs Console.OnLoad when the game is entered; the window comes from the
	// shared unhardcoded `console.chu` (Console.py:12–31), so it exists for every install.
	Console: ConsoleGui,
	Container: ContainerGui,
	ExportFile: ExportFileGui,
	GUILOAD: GUILOADGui,
	Start: StartGui,
	Start2: Start2Gui,
	// Port addition (mechanics/runtime/boot-order.md §3): the dev quickstart, GemRB's demo/Start.py +
	// demo/SetupGame.py chain, armed by a host dev entry in place of Start.
	DevStart: DevStartGui,
	DevSetup: DevSetupGui,
	Game: GameGui,
	MessageWindow: MessageWindowGui,
	GUIWORLD: GUIWORLDGui,
	// Game::LoadMap's StartLoadScreen/SetLoadScreen (Game.cpp:861)
	LoadScreen: LoadScreenGui,
	// Interface.cpp:720/:725 EF_SELECTION/EF_UPDATEANIM callbacks (GUIScript.cpp
	// RunFunction); functions take the GUI svc (boot's dialogGuiSvc extras).
	GUICommonWindows: GUICommonWindowsGui,
	// Character generation scripts, loaded by name from SetNextScript
	// (Interface.cpp:889–893); each OnLoad takes the GemRB facade services.
	CharGen: CharGenGui,
	CharGen2: CharGen2Gui,
	CharGen3: CharGen3Gui,
	CharGen4: CharGen4Gui,
	CharGen5: CharGen5Gui,
	CharGen6: CharGen6Gui,
	CharGen7: CharGen7Gui,
	CharGen8: CharGen8Gui,
	CharGen9: CharGen9Gui,
	CharGenEnd: CharGenEndGui,
	GUICG1: GUICG1Gui,
	GUICG10: GUICG10Gui,
	GUICG2: GUICG2Gui,
	GUICG22: GUICG22Gui,
	GUICG23: GUICG23Gui,
	GUICG24: GUICG24Gui,
	ImportFile: ImportFileGui,
	ImportGame: ImportGameGui,
	GUICG3: GUICG3Gui,
	GUICG4: GUICG4Gui,
	GUICG5: GUICG5Gui,
	GUICG6: GUICG6Gui,
	GUICG7: GUICG7Gui,
	GUICG8: GUICG8Gui,
	GUICG9: GUICG9Gui,
	GUIPortraitCommon: GUIPortraitCommonGui,
	GUICG15: GUICG15Gui,
	GUICG19: GUICG19Gui,
	GUICG13: GUICG13Gui,
	// RunFunction targets outside the chargen/loop set (audit w6-guiopt F1/F2/F5/F12
	// + w6-guimg G1): the options/quit-message window (Interface.cpp:1103 calls
	// GUIOPT.OpenQuitMsgWindow), the movie list, the save window, the start-menu
	// options, and the mage/sequencer window (fxCreateContingency/fxCreateSpellSequencer
	// call GUIMG.OpenSequencerWindow via Interface.js runGUI).
	GUIOPT: GUIOPTGui,
	GUIMOVIE: GUIMOVIEGui,
	GUISAVE: GUISAVEGui,
	MenuWindow: MenuWindowGui,
	GUICommon: GUICommonGui,
	GUIMG: GUIMGGui,
	// w8 V1: the modules the engine itself dispatches to by name (Interface::HandleEvents
	// EF_* flags, Game/GameControl/Actor RunFunction call sites). They were ported but
	// unregistered, so every dispatch logged "not available" and no-oped.
	PortraitWindow: PortraitWindowGui, // Interface.cpp:729 EF_PORTRAIT UpdatePortraitWindow
	ActionsWindow: ActionsWindowGui, // Interface.cpp:739 EF_ACTION UpdateActionsWindow
	GUIMA: GUIMAGui, // Interface.cpp:758 EF_SHOWMAP ShowMap + GameControl.cpp:2530 ToggleMapWindow + OpenTravelWindow
	GUISTORE: GUISTOREGui, // Interface.cpp:774 EF_OPENSTORE OpenStoreWindow
	TextScreen: TextScreenGui, // Interface.cpp:804 EF_TEXTSCREEN StartTextScreen
	PartyReform: PartyReformGui, // Game.cpp:1673 party-overflow OpenReformPartyWindow
	Clock: ClockGui, // Game.cpp:1448 UpdateClock
	GUIINV: GUIINVGui, // GameControl.cpp:2528 ToggleInventoryWindow
	GUIREC: GUIRECGui, // records window (keymap/SetNextScript rows)
	GUIPR: GUIPRGui, // priest spellbook window
	GUIJRNL: GUIJRNLGui, // journal window
	GUISONGS: GUISONGSGui, // song/sound options window (GUIOPT row)
	LUCommon: LUCommonGui, // Actor.cpp:6259 ApplyFeats
	CommonWindow: CommonWindowGui, // keymap Hide_Interface / Right_Interface rows
	// w9-GUISC-2: the remaining `SetNextScript` targets in the tree. Start2.py:22
	// binds the main menu's Options button to StartOpt, and TextScreen.py:185's
	// finale path sets QuitGame, which hands over to DemoEnd on the demo build.
	StartOpt: StartOptGui, // Start2.py:22 SetNextScript("StartOpt")
	QuitGame: QuitGameGui, // TextScreen.py:185, QuitGame.py:10
	DemoEnd: DemoEndGui, // QuitGame.py:14 SetNextScript("DemoEnd")
});

/**
 * GameType → the GUIScripts directory that game uses (GUIScript.cpp:13253–13261).
 *
 * Upstream puts the generic `GUIScripts/` directory on `sys.path` first and then inserts the
 * game's own directory BEFORE it, so a game-specific file wins over the shared one. Three game
 * types share another game's directory: `how` uses `iwd`, and both `bg2ee` and `bgee` use `bg2`
 * (their scripts are the BG2 ones).
 */
// iwdee (r2275, port extension): IWD:EE's CHUs are the EE (BG2-layout) windows, so it takes
// the bg2 scripts exactly like bgee; upstream has no mapping for it (GUIScript.cpp:13241–13242).
/**
 * fx_set_panic_state's flight (FXOpcodes.cpp:1903–1923), "a simplified Actor::Panic": deselect,
 * the panic verbal, then a round-long RunAwayFrom (IWD map dimensions) / RunAwayFromNoInterrupt
 * from the caster, or RandomWalk without one, marked int2Parameter = 1 so the next round's copy
 * replaces it. Upstream `assert(action)`s (:1917); the port logs both ways the action can be
 * missing instead of returning silently (rule 12, DMA-1).
 * @param {object} target the panicking actor
 * @param {object|null} caster the effect's caster object, or null
 * @param {{game?: object|null, vbSpecialCount?: number, compiler?: object|null,
 *   iwdMapDimensions?: boolean, roundSize: number}} deps
 */
export function panicFleeCore(target, caster, deps) {
	const {
		game = null,
		vbSpecialCount = 0,
		compiler = null,
		iwdMapDimensions = false,
		roundSize,
	} = deps;
	if (target.InParty) game?.selectActor(target, false, 0 /* SELECT_NORMAL */);
	target.verbalConstant(1 /* Verbal::Panic */, vbSpecialCount);
	const text = caster
		? iwdMapDimensions
			? "RunAwayFrom([-1],300)" // iwd troll scripts are incompatible with full panic
			: "RunAwayFromNoInterrupt([-1],300)"
		: "RandomWalk()";
	if (!compiler) {
		Log(
			LogLevel.ERROR,
			"FXOpcodes",
			"fx_set_panic_state: no script compiler to generate {} for {}",
			text,
			target.getScriptName?.() ?? "?",
		);
		return;
	}
	const action = caster
		? compiler.generateActionDirect(text, caster)
		: compiler.generateAction(text);
	if (!action) {
		Log(
			LogLevel.ERROR,
			"FXOpcodes",
			"fx_set_panic_state: could not generate {} for {}",
			text,
			target.getScriptName?.() ?? "?",
		);
		return;
	}
	action.int0Parameter = roundSize;
	action.int2Parameter = 1; // mark as our own
	const current = target.getCurrentAction();
	if (current && current.int2Parameter === 1) target.releaseCurrentAction();
	target.addActionInFront(action);
}

/** The strings behind <DAYNIGHT> and <DAYNIGHTALL>, per game (TOKEN-DAY-1; read in its dialog.tlk). */
const DAY_PART_STRREFS = Object.freeze({
	bg2ee: { day: 4388, night: 4389, morning: 4390, afternoon: 4391, evening: 4392 },
	bgee: { day: 24572, night: 24573, morning: 24574, afternoon: 24575, evening: 24576 },
});

export const GUI_SCRIPT_GAME_DIR = Object.freeze({
	how: "iwd",
	bg2ee: "bg2",
	bgee: "bg2",
	iwdee: "bg2",
	// Port extension (decisions.md 2026-12-14): PST:EE ships the classic PST CHU packs, so it
	// runs the pst scripts, as how runs iwd's. Upstream would look for GUIScripts/pstee, which
	// does not exist (GUIScript.cpp:13248–13254).
	pstee: "pst",
});

/**
 * The per-game GUIScript tables, tried before the generic one (`sys.path` order,
 * GUIScript.cpp:13266). A window only appears here when its Python original differs between
 * games; everything else resolves through the flat table, which holds the bg2 scripts the port
 * was built against. Keyed by the ALIASED directory name (`GUI_SCRIPT_GAME_DIR`).
 */
const GAME_SCRIPT_MODULES = Object.freeze({
	iwd2: Object.freeze({
		// iwd2/QuitGame.py:10–12 is a pure hand-off to the shared death window, where bg2's
		// QuitGame quits and then chooses DemoEnd/Start by the QuitGame3 var.
		QuitGame: QuitGameIwd2Gui,
		// iwd2/Game.py asks for protagonist mode 2 (bg2 asks for 1), sets the save-dir token
		// before the message window, and upgrades saves straight to expansion 3.
		Game: GameIwd2Gui,
		// iwd2/Songs.py is IWD2-only: it lists the MUSIC table (songs instead of credits) on the
		// GUIMOVIE window. Nothing else in the tree loads MUSIC.
		Songs: SongsIwd2Gui,
		// iwd2/Start.py is the main menu itself: no campaign chooser (bg2's Start.py picks
		// SoA/ToB), a SaveDir of mpsave, the defend default bar and New Game → SPParty.
		Start: StartIwd2Gui,
		// iwd2/SPParty.py is what that menu's New Game loads: the party.ini list, whose
		// Done hands over to SPParty2 (or SPPartyFormation for the first entry).
		SPParty: SPPartyIwd2Gui,
		// iwd2/SPParty2.py — the create-then-form second half of that select.
		SPParty2: SPParty2Iwd2Gui,
		// iwd2/SPPartyFormation.py — where chargen ends: the six slots, the review sheet over
		// the formation window, and EnterGame (equipping the new party first).
		SPPartyFormation: SPPartyFormationIwd2Gui,
		// The first three chargen pages of IWD2's chain (CharOverview.py:18–28 step order):
		// gender (two radio pairs on one variable), race (RACETEXT rows and the subrace
		// branch) and alignment (ALIGNMNT decides which buttons are live).
		Gender: GenderIwd2Gui,
		Race: RaceIwd2Gui,
		Alignment: AlignmentIwd2Gui,
		// iwd2/SubRaces.py — what Race hands over to when SUBRACES.PURE_RACE is non-zero:
		// four buttons (the pure race + three named subraces) that all bind `Race`.
		SubRaces: SubRacesIwd2Gui,
		// iwd2/Class.py — the class/kit page the "Class" step opens: two passes over the
		// same buttons, the first from `clsrcreq` and the second from the picked class's kits.
		Class: ClassIwd2Gui,
		// iwd2/Appearance.py — the colour page: the paperdoll seeded from the chosen
		// portrait, in the IWD2 "G11" stance, saved only by Done.
		Appearance: AppearanceIwd2Gui,
		// iwd2/ImportFile.py — the overview's Import button: a .CHR list that creates the
		// picked character straight into the chargen slot.
		ImportFile: ImportFileIwd2Gui,
		// iwd2/CSound.py — the voice-set page: CHR_SOUNDS in the window, CHARSND order for
		// the previews, and the gender's first set preselected.
		CSound: CSoundIwd2Gui,
		// iwd2/GUILOAD.py — the load window over `mpsave`: five rows redrawn from the save
		// list, each row carrying its own index in the button value.
		GUILOAD: GUILOADIwd2Gui,
		// iwd2/GUIWORLD.py — IWD2's own world overlay: the pack places the continue button
		// (the shared file moves it under the message pane), GS_DIALOG refreshes the pane's
		// control status, and the death reason travels in `QuitGame1` because IWD2 alone has
		// a plot-critical death window (`Actor.cpp:5784–5787` asks for it by name).
		GUIWORLD: GUIWORLDIwd2Gui,
		// iwd2/GUIINV.py — IWD2's own inventory window: the transposed ground slots, four
		// colour pickers, portrait 84, the removed info label and the four quick-weapon radios.
		GUIINV: GUIINVIwd2Gui,
		// iwd2/GUISPL.py — the spellbook: the book radios, the memorised page, the book-spell page,
		// the three sub-windows and the memorise/unmemorise transactions. Keymap row
		// `Spellbook GUISPL ToggleSpellBookWindow` (unhardcoded/shared.js:755) now resolves.
		GUISPL: GUISPLIwd2Gui,
		// iwd2/GUIJRNL.py — the chapter diary only: no section radios, no sort toggle and no
		// note editor (bg2's copy has all three), and the date stamp publishes `GAMEDAY`
		// where bg2's publishes `GAMEDAYS`.
		GUIJRNL: GUIJRNLIwd2Gui,
		// iwd2/Skills.py, iwd2/Feats.py — the two level-up pages that spend points; then
		// iwd2/Spells.py, the spell step: a dispatcher (nothing to pick goes straight on to the
		// record sheet) rather than a window of its own.
		Skills: SkillsIwd2Gui,
		Feats: FeatsIwd2Gui,
		Spells: SpellsIwd2Gui,
		// iwd2/LoadScreen.py — the load screen on the way into a game: areaload picture,
		// GTRBPSK2 skull and a pause as the window closes.
		LoadScreen: LoadScreenIwd2Gui,
		// iwd2/Name.py — the chargen name page: the only one with no CharOverview dependency.
		Name: NameIwd2Gui,
		// iwd2/CharOverview.py — the shared chargen frame every chargen window builds on.
		CharOverview: CharOverviewIwd2Gui,
		// iwd2/CharGen.py … CharGen8.py — the eight chargen step pages, in walking order:
		// the base creature, then gender, race, class/kit, alignment, the rolled abilities,
		// the hated race and the appearance. Each one is a couple of stat writes plus
		// CharOverview.UpdateOverview(n); bg2's same-named pages are a different flow.
		CharGen: CharGenIwd2Gui,
		CharGen2: CharGen2Iwd2Gui,
		CharGen3: CharGen3Iwd2Gui,
		CharGen4: CharGen4Iwd2Gui,
		CharGen5: CharGen5Iwd2Gui,
		CharGen6: CharGen6Iwd2Gui,
		CharGen7: CharGen7Iwd2Gui,
		CharGen8: CharGen8Iwd2Gui,
		// iwd2/GUIREC.py — the record sheet. Slice 1 is the window-free core (exportable, ECL,
		// next-level xp, the bonus-spell matrix, favoured class/enemy, the text builders); the
		// panes, the help window and the level-up windows follow in later rounds.
		GUIREC: GUIRECIwd2Gui,
		// iwd2/CharGen9.py — the last chargen page: it finalises the character (resistances,
		// saves, hp, gold, level, biography) and hands over to SPPartyFormation, and owns
		// the GUICG 51 bio editor. bg2's CharGen9 only shows the overview.
		CharGen9: CharGen9Iwd2Gui,
		// iwd2/Options.py — GUIOPT 13 with the keyboard button, reached from Start's
		// Options and the only page that disables the STARTWIN alias while it is up.
		Options: OptionsIwd2Gui,
		// iwd2/MessageWindow.py — not a variant of the shared file: IWD2 loads the whole bottom
		// HUD itself (windows 0, 1 and 7) and swaps the two text areas between them when a
		// dialogue starts. `iwd2/Game.py`'s `import MessageWindow` resolves here because GemRB
		// puts the game's own dir first on sys.path (GUIScript.cpp:13253–13266), and
		// Interface.cpp:752's UpdateControlStatus call resolves through this table.
		MessageWindow: MessageWindowIwd2Gui,
	}),
	// Phase 8 (r2021): PST's own scripts join the same overlay, one file at a time. Its QuitGame
	// owns the whole endgame (four movies picked by QuitGame1/2, then the death window or the
	// credits tail) — bg2's quits straight away and iwd2's hands off to GUIWORLD.
	pst: Object.freeze({
		QuitGame: QuitGamePstGui,
		// pst/GUIREC.py — the record sheet: the window (GUIREC 3), the information and
		// biography pages (5, 12) and the level-up page (4) with the accept and the
		// specialisations. `GetStatOverview`/`GetCharacterHeader` are the shared builders.
		GUIREC: GuiRecPstGui,
		// pst/GUIOPT.py — the options pages: the "peacock tail" main window (it pauses once and
		// force-saves the config), the video/audio/gameplay/feedback/autopause modals, the
		// load/quit questions (the Load Game label is whitespace-squished), the key map
		// (GUIKEYS 0, data-driven pages) and the movie list (GUIMOVIE 0).
		GUIOPT: GuiOptPstGui,
		// pst/Clock.py — PST's dial, not the shared CGEAR/CDIAL one: the WMTIME animation, an
		// unpause-on-press, and the three CLOCK_* tokens of a 12-hour game day.
		Clock: ClockPstGui,
		// pst/PortraitWindow.py — GUIWORLD:1 with six `portrait`-bound slots, the FILLBAR HP bar
		// (clipped picture or "hp / max" text, per slot's `Health Bar Settings` bit) and the
		// two-portrait state animation. The shared PortraitWindow.py is the BG2/EE pane instead.
		PortraitWindow: PortraitWindowPstGui,
		// pst/GUIWORLD.py — the dialog Continue/End button lives on MSGWIN control 0 (strrefs
		// 34602/34603, press copying DialogOption into DialogChoose) and pack window 27 is the
		// thirteen-button formation picker. Both files import each other upstream; the port keeps
		// that cycle.
		// pst/FloatMenuWindow.py — the right-click wheel (GUIWORLD 3) for PST's HAS_FLOAT_MENU:
		// seven modes over five slot buttons, a pause + selection-handler hijack, and OnClose
		// *using* whatever slot was selected (item, weapon or spell).
		FloatMenuWindow: FloatMenuWindowPstGui,
		GUIWORLD: GuiWorldPstGui,
		// pst/MessageWindow.py — PST's own bottom HUD: it loads windows 0, 2 and 7 itself rather
		// than taking the host's pane, shifts the portrait window 16 px left, replaces (not ORs)
		// the message text area's flag word, and paints the party's gold into label 0x10000003
		// whenever a dialog flag is up.
		MessageWindow: MessageWindowPstGui,
		// pst/Game.py — EnterGame sets the party size and the protagonist mode, then hands to PST's
		// own HUD; CheckKarachUpgrade is Dak'kon's blade upgrade, run by Actions.cpp with three
		// arguments (which is what made the `Game` dispatch drop them a bug).
		Game: GamePstGui,
		// pst/Start.py — the three-movie intro chain, the single START window 0 menu (New Life,
		// Resume, Quit + Escape), the fixed 640×30 version label on FONTDLG and `Main.mus`; the Quit
		// press is a grey-shadowed modal START window 3.
		Start: StartPstGui,
		// pst/Maze.py + maze_defs.py — the modron maze generator: a random spanning tree over the 8×8
		// table (4/6/8 per difficulty, 5/12/20 traps), then per-area exit rewiring the first time a
		// room is entered.
		Maze: MazePstGui,
		// pst/GUIINV.py — the avslots-driven sheet: 46 remapped slots (SlotMap from the
		// character's SPECIFIC row), the 0-based ItemButton var, the blue/red stack border
		// pair, the ten ground buttons and PST's own OnAutoEquip dustman-robe hack.
		GUIINV: GuiInvPstGui,
		// pst/GUIMA.py — GUIMA:3 (BG2's page is GUIMAP:2): the authored note editor is
		// control 4, linked to a map control built around it and reparented under it, with
		// the MAPNAME row as the name label; the travel pane is GUIWMAP:0 under WIN_PSTWMAP.
		GUIMA: GuiMaPstGui,
		// pst/GUILOAD.py — its own four-row page, not the shared binder: cancel 46, load 14–17,
		// delete 18–21, previews 1–4, portraits from 22, scrollbar 13, labels 0x10000004/0x10000008,
		// and every row button carrying its row in the `LoadIdx` dictionary variable.
		GUILOAD: GuiLoadPstGui,
		// pst/GUIMG.py — not the shared 837-line sorcerer book: the plain 12-memorized / 20-known
		// grid on controls 2–13 / 14–33, level arrows on 0/1, the info window GUIMG:4 and the
		// unmemorize confirmation GUIMG:6.
		GUIMG: GuiMgPstGui,
		// pst/GUIPR.py — the priest twin of pst/GUIMG: 12 memorized on 2–13 (border +
		// `Memorized` binding, re-installed each redraw), 20 known on 14–33 whose values the
		// draw writes, levels 0–5, the visibility gate, info window GUIPR:4 and confirm GUIPR:6.
		GUIPR: GuiPrPstGui,
		// pst/GUISAVE.py — the load page's twin with one extra "new game" row: cancel 46, save
		// 14–17 (`SaveIdx`), delete 18–21, previews 1–4, portraits 22+i*6+j, detail window 1,
		// delete question on window 3 (the page is hidden, not shadowed), and both windows toggling.
		GUISAVE: GuiSavePstGui,
		// pst/GUIJRNL.py — no chapters, sections or user entries: quests and beasts are recomputed
		// from quests.ini/beasts.ini on every open, and the log prints the last 250 chapter-0
		// entries with a day counter from the YEARS table.
		GUIJRNL: GuiJrnlPstGui,
		// pst/NewLife.py — PST's chargen page as GUICG 0: 21 points over six stats clamped to
		// 9…18 with the 18/xx STR ladder, and the same page reused for TNO's level-up (pool =
		// the level difference, limits 25, Cancel disabled).
		NewLife: NewLifePstGui,
		// pst/LoadScreen.py — PST's load screen: no loadhint table at all, the game's own
		// STR_LOADMOS mosaic or one of three random families by screen kind (GUILS/GUISG/
		// GUIDS10), and the GSKULOFF→GSKULON skull on the bar's EndReached.
		LoadScreen: LoadScreenPstGui,
	}),
});

/**
 * The per-game `Autodetect` modules `GameType=auto` runs: all seven the pinned checkout ships
 * (`GUIScripts/<dir>/Autodetect.py`). GUIScript.cpp:13277–13304 walks the directories and runs
 * each body; a hint replaces the winner only when strictly heavier (GUIScript.cpp:12699), so
 * on a tie the first directory wins. The keys keep the checkout's alphabetical order for
 * that tie, though no two shipped bodies can tie on one install (AUTODET-1, r2183). Each
 * entry probes the file dictionary `AutodetectCommon` built from the game path and adds a
 * weighted hint. The flat directory is BG2's, the way every other bg2 script is flat.
 */
export const AUTODETECT_MODULES = Object.freeze({
	// bg1/Autodetect.py — the three shared start-up files, priority 80.
	bg1: AutodetectBg1Gui,
	bg2: AutodetectBg2Gui,
	// demo/Autodetect.py — GemRB's GPL demo (three PNG screens + riddler.dlg), priority 110.
	demo: AutodetectDemoGui,
	// iwd/Autodetect.py — EXPTABLE/MUSIC on top of the shared files: iwd 90, or how 95 with
	// CHMB1A1.BAM and TRACKING.2DA.
	iwd: AutodetectIwdGui,
	iwd2: AutodetectIwd2Gui,
	// pst/Autodetect.py — START.CHU + STARTPOS/STARTARE.2DA and the three PST-only files
	// VAR.VAR, RESDATA.INI, BEAST.INI, for a priority-100 hint.
	pst: AutodetectPstGui,
	// test/Autodetect.py — PALETTE0.PNG (listed twice upstream), priority 110.
	test: AutodetectTestGui,
});

/**
 * The runner boot injects into `createGameSources` for `GameType=auto`: list the game path
 * (`AutodetectCommon.py:12–19`), then run the hints against the mounted game. `HasResource`
 * (GUIScript.cpp:10617–10630) is what finds the probe files a stock install keeps in its BIFs.
 * The hint globals live as long as the process upstream, which runs one game; a host can boot a
 * second game in the same realm, so each vote starts clean.
 *
 * @param {string} gamePath the mount root (`config.GamePath`)
 * @param {import("@gemrb-js/formats/core/ResourceManager.js").ResourceManager} resourceManager the mounted game
 * @returns {string} the detected type, or "" when nothing matched
 */
function runAutodetect(gamePath, resourceManager) {
	loadFileDict(gamePath ?? "");
	resetGameTypeHint();
	const hintFace = {
		AddGameTypeHint: (type, weight) => addGameTypeHint(type, weight),
		HasResource: (resRef, type, silent) => resourceManager.exists(resRef, type, silent),
	};
	return autodetectGameType(hintFace, Object.values(AUTODETECT_MODULES));
}

/**
 * Resolve a window's module for a game: the game's own table first, the generic one second
 * (GUIScript.cpp:13266's `sys.path` order). An unknown game type has no table of its own and
 * therefore always lands on the generic one, which is what upstream's directory fallback does.
 *
 * @param {string} gameType `bg2`, `bg2ee`, `iwd2`, `how`, …
 * @param {string} moduleName the window/module name, e.g. `"QuitGame"`
 * @param {object} [overlay] per-game tables (tests inject their own)
 * @returns {object|undefined} the module namespace
 */
export function resolveGuiScriptModule(gameType, moduleName, overlay = GAME_SCRIPT_MODULES) {
	const dir = GUI_SCRIPT_GAME_DIR[gameType] ?? gameType;
	return overlay[dir]?.[moduleName] ?? GUI_SCRIPT_MODULES[moduleName];
}

/**
 * Whether the game has a script of its own under this name, in place of the shared one.
 * @param {string} gameType
 * @param {string} moduleName
 * @returns {boolean}
 */
export function hasOwnGuiScript(gameType, moduleName) {
	return resolveGuiScriptModule(gameType, moduleName) !== GUI_SCRIPT_MODULES[moduleName];
}

/**
 * The SoundMgr resource extensions music is looked up under, in plugin registration
 * order: ACMReader registers acm + wav (ACMReader.cpp:132–133), OGGReader ogg
 * (OGGReader.cpp:163). MUSImporter::PlayMusic asks the ResourceManager for a SoundMgr
 * (MUSImporter.cpp:265), which tries these. BG2 and BG2:EE music is all .acm.
 */
export const MUSIC_SOUND_EXTS = Object.freeze(["acm", "wav", "ogg"]);

/**
 * `GetResourceHolder<SoundMgr>(resref)` for every play-by-resref seam (Playback.cpp:195):
 * the ResourceManager walks every descriptor registered for SoundMgr — the same
 * acm/wav/ogg list music uses — type by type, each across the whole search path
 * (ResourceManager.cpp:206–219), and reports a miss with every name it tried (:220–224).
 * The port used to ask for `.wav` alone, so an `.acm`/`.ogg`-only sound read as missing
 * (wave-15 W15-21).
 *
 * @param {{ getBytesSync(ref: string, type: number): Uint8Array|null }} scheduler
 * @param {string} key upper-cased resref
 * @param {{ warning(owner: string, fmt: string, ...args: unknown[]): void }|null} logger
 * @returns {Uint8Array|null}
 */
export function readSoundBytesSync(scheduler, key, logger) {
	for (const ext of MUSIC_SOUND_EXTS) {
		const bytes = scheduler.getBytesSync(key, extToType(ext));
		if (bytes) return bytes;
	}
	logger?.warning(
		"ResourceManager",
		"Couldn't find '{}'... Tried {}",
		key,
		MUSIC_SOUND_EXTS.map((ext) => `${key}.${ext}`).join(" "), // ResourceManager.js:81 shape
	);
	return null;
}

/** GUIScript.cpp RunFunction resolves Python names; JS ports use lower camel case.
 *
 * Python is case-sensitive and the module dict carries the authored name, so the port
 * needs a rename map: `MenuWindow.AIPress` (MenuWindow.py:277) is exported as
 * `aiPress`. A single-character lowerFirst is not enough — an uppercase acronym run
 * (`AIPress`, `GetGUISpellButtonCount`) would resolve to `aIPress`/`getGUISpellButtonCount`
 * and die (w9-GUISC-28). Resolution order: exact name, lowerFirst (the common
 * `openStoreWindow` shape), then a case-insensitive index built per module. The index
 * is keyed by the module namespace object in a WeakMap, so nothing is retained beyond
 * the module's own lifetime (rule 21). */
const guiScriptNameIndex = new WeakMap();

function indexGUIScriptModule(mod) {
	let index = guiScriptNameIndex.get(mod);
	if (index) return index;
	index = new Map();
	for (const key of Object.keys(mod)) {
		if (typeof mod[key] !== "function") continue;
		const lowered = key.toLowerCase();
		const prior = index.get(lowered);
		// Two exports differing only by case are ambiguous — upstream Python has one
		// name each, so keep the first and let the caller see no resolution otherwise.
		if (prior === undefined) index.set(lowered, key);
		else if (prior !== key) index.set(lowered, null);
	}
	guiScriptNameIndex.set(mod, index);
	return index;
}

/**
 * RunFunction's dispatch rule (Interface.cpp:1964–1972): resolve the module by GameType, then decide
 * what arguments the function receives. `Container`/`MessageWindow` bind their own services, so an
 * argument-less call passes none; every other module gets the `GemRB` facade. `Game` is the exception
 * that needs **both**: `EnterGame` takes none, but `Actions.cpp:3037–3084` runs
 * `Game.CheckKarachUpgrade` with three (globalID, moraleDelta, levelDelta) — dropping them silently
 * made every PST blade upgrade fail, which is why they are forwarded here.
 *
 * Exported so the law is testable without a live Boot.
 */
export function dispatchGuiScriptFunction(
	moduleName,
	fnName,
	gameType = null,
	svc = null,
	...args
) {
	const fn = resolveGUIScriptFunction(moduleName, fnName, gameType);
	if (!fn) {
		// Engine-side refusal (rule 12): Log works headless, hosts project it.
		Log(LogLevel.WARNING, "GUIScript", "RunFunction: {}.{} not available", moduleName, fnName);
		return null;
	}
	// LUCommon.ApplyFeats (Actor.cpp:6259) is the other: it takes the actor id and needs
	// the facade for IDLUCommon.LearnFeatInnates (CHU-94).
	// GUIWORLD.DeathWindow takes the EE GameOver action's text beside the facade.
	if (moduleName === "Game" || moduleName === "LUCommon" || moduleName === "GUIWORLD")
		return fn(svc, ...args);
	const boundModule = moduleName === "Container" || moduleName === "MessageWindow";
	return fn(...(args.length || boundModule ? args : [svc]));
}

/**
 * Whether the armed `Start` (Interface.cpp:408) resolves to a ported module that serves this
 * game. Port addition: upstream always ships the game's own Start.py; a pack whose Start is not
 * ported yet (classic iwd/how) falls back to bg2's, whose `servesGame` refuses. The host uses
 * this to refuse the start flow loudly instead of waiting on a menu that never opens.
 * @param {{ gameType?: string }} svc the GUIScript facade (GameCheck reads gameType, bg2Demo)
 */
export function hasStartFlow(svc) {
	const mod = resolveGuiScriptModule(svc?.gameType ?? "", "Start");
	if (!mod) return false;
	return typeof mod.servesGame === "function" ? mod.servesGame(svc) : true;
}

export function resolveGUIScriptFunction(moduleName, fnName, gameType = null) {
	// The game-aware form is what engine dispatch uses (a window may differ per game); the
	// two-argument form stays for callers that only know a module name (tests, Feats).
	const mod = gameType
		? resolveGuiScriptModule(gameType, moduleName)
		: GUI_SCRIPT_MODULES[moduleName];
	if (!mod) return undefined;
	const direct = mod[fnName] ?? mod[fnName.charAt(0).toLowerCase() + fnName.slice(1)];
	if (direct) return direct;
	const exportName = indexGUIScriptModule(mod).get(String(fnName).toLowerCase());
	return exportName ? mod[exportName] : undefined;
}

/** GUIScript resource extensions map to ResourceManager's SClass_ID values. */
export function guiHasResource(gameData, ref, type, silent = false) {
	const resourceType = typeof type === "string" ? extToType(type.toLowerCase()) : type;
	if (resourceType == null) {
		Log(LogLevel.WARNING, "GUIScript", "HasResource: unknown type {} for {}", type, ref);
		return false;
	}
	return gameData.exists(ref, resourceType, !!silent);
}

/**
 * LoadSymbol ("gemact"/"gemtrig") through GemRB's search path: the game's own table
 * wins whole, and only a *missing* one falls back to the vendored unhardcoded/shared
 * copy (Interface.cpp:328–401 mounts unhardcoded/shared last, and
 * ResourceManager::GetResourceStream resolves per resource, ResourceManager.cpp:166).
 *
 * Marked deviation, actions only: the demo's gemact.ids is partial (it has no
 * ForceSpellRES, which scroll/cast-spell effects need), so absent entries are filled
 * from the shared table with the game's own entries winning — IdsTable.findString scans
 * backward, so the game text goes last. `gemtrig` must NOT be merged: SetupOverrideTriggers
 * remembers the first entry named NextTriggerObject(O:Object*) in table order
 * (GameScript.cpp:1606), so a merged shared line would silently take over the game's own
 * id (IWD2 declares only 0x4100; the shared table also carries 0x40e0).
 *
 * A shared entry whose number the game's own action.ids gives to another action stays out (ACTIONID-1). The number 394 is
 * SetTrackString in the shared list and MoveContainerContents in the Enhanced Editions.
 * Upstream has no such clash, because the list it ships for them does not hold the shared entries.
 *
 * @param {string} name "gemact" | "gemtrig"
 * @param {object|null} gameTable the game's parsed table, null when absent
 * @param {Record<string, string>} sharedTables the vendored unhardcoded/shared texts
 * @param {(text: string, name: string) => object} parseIds
 * @param {object|null} [actionTable] the game's own action.ids
 * @returns {object|null}
 */
export function loadScriptSymbolTable(name, gameTable, sharedTables, parseIds, actionTable = null) {
	const fallbackText = name === "gemact" || name === "gemtrig" ? sharedTables[`${name}.ids`] : null;
	if (!fallbackText) return gameTable;
	if (!gameTable) return parseIds(fallbackText, name);
	// a found but empty table shadows shared, exactly as the search path does
	if (!gameTable.entries.length) return gameTable;
	if (name === "gemact") {
		const asText = (entries) => entries.map((e) => `${e.value} ${e.symbol}`).join("\n");
		const verb = (symbol) => symbol.split("(")[0].trim().toLowerCase();
		const taken = ({ value, symbol }) => {
			const own = (actionTable?.entries ?? []).filter((e) => e.value === value);
			return (
				own.length > 0 && !own.some((e) => ["reserved", verb(symbol)].includes(verb(e.symbol)))
			);
		};
		// 113 is ForceSpell and ForceSpellRES in both: the game's list has several names for a number
		const free = parseIds(fallbackText, name).entries.filter((e) => !taken(e));
		return parseIds(`${asText(free)}\n${asText(gameTable.entries)}`, name);
	}
	return gameTable;
}

import { addOutlineLetters } from "@gemrb-js/formats/core/GUI/TextSystem/OutlineLetters.js";
import { PluginMgr } from "@gemrb-js/formats/core/PluginMgr.js";
import { GA, IE } from "@gemrb-js/formats/includes/ie_stats.js";
import { SClassID } from "@gemrb-js/formats/includes/SClassID.js";
import { parse2da } from "@gemrb-js/formats/plugins/2DAImporter/2DAImporter.js";
import { loadBamFontFromFactory } from "@gemrb-js/formats/plugins/BAMImporter/BAMFontManager.js";
import { parseBamSync } from "@gemrb-js/formats/plugins/BAMImporter/BAMImporter.js";
import { BMPImporter, decodeBmp } from "@gemrb-js/formats/plugins/BMPImporter/BMPImporter.js";
import { getCondition, importDialog } from "@gemrb-js/formats/plugins/DLGImporter/DLGImporter.js";
import { importEffect, parseEff } from "@gemrb-js/formats/plugins/EFFImporter/EFFImporter.js";
// IDS decode lives in the engine plugin (Phase 2 core-mirror-gemrb), not @grb/core.
import { parseIds } from "@gemrb-js/formats/plugins/IDSImporter/IDSImporter.js";
import { parseIni } from "@gemrb-js/formats/plugins/INIImporter/INIImporter.js";
import { importItem, parseItm } from "@gemrb-js/formats/plugins/ITMImporter/ITMImporter.js";
import { parseMosSync } from "@gemrb-js/formats/plugins/MOSImporter/MOSImporter.js";
import { parsePlt } from "@gemrb-js/formats/plugins/PLTImporter/PLTImporter.js";
import {
	PngImporter,
	registerPngPlugin,
} from "@gemrb-js/formats/plugins/PNGImporter/PNGImporter.js";
import {
	createSavedResourceSource,
	parseSav,
} from "@gemrb-js/formats/plugins/SAVImporter/SAVImporter.js";
import { importSpell, parseSpl } from "@gemrb-js/formats/plugins/SPLImporter/SPLImporter.js";
import { UAW } from "./includes/ie_action.js";
import { HCStrings } from "./includes/strrefs.js";
import { actorCreBytes, parseAre, parseAreEntities } from "./plugins/AREImporter/AREFormat.js";
import { importArea, makeTileProps } from "./plugins/AREImporter/AREImporter.js";
// CRE/EFF/ITM/SPL decode lives in the engine plugins (Phase 2 core-mirror-gemrb).
import {
	importCharacter,
	importCreature,
	parseCre,
	putCharacter,
} from "./plugins/CREImporter/CREImporter.js";
import { applyHitterExtension, buildFxOpcodes } from "./plugins/FXOpcodes/handlers.js";
import {
	importCampaignTemplate,
	importSavedGame,
	parseGam,
	resolveSavedGameArea,
} from "./plugins/GAMImporter/GAMImporter.js";
import {
	addGameTypeHint,
	autodetectGameType,
	gameGetFormation,
	gameGetPartyGold,
	getJournalEntry,
	getJournalSize,
	getQuickWeapon,
	actorOf as guiActorOf,
	addNewArea as guiAddNewArea,
	countEffects as guiCountEffects,
	createItem as guiCreateItem,
	createMovement as guiCreateMovement,
	createPlayer as guiCreatePlayer,
	fillPlayerInfo as guiFillPlayerInfo,
	getGameString as guiGetGameString,
	getPlayerStat as guiGetPlayerStat,
	getSlotItem as guiGetSlotItem,
	getSprite as guiGetSprite,
	getSystemVariable as guiGetSystemVariable,
	prepareSpontaneousCast as guiPrepareSpontaneousCast,
	restParty as guiRestParty,
	runRestScripts as guiRunRestScripts,
	setCreatureStat as guiSetCreatureStat,
	setEquippedQuickSlot as guiSetEquippedQuickSlot,
	setupQuickItemSlot as guiSetupQuickItemSlot,
	spellCast as guiSpellCast,
	useItem as guiUseItem,
	installPythonBindings,
	resetGameTypeHint,
	setJournalEntry,
	updateJournalNote,
} from "./plugins/GUIScript/GUIScript.js";
import { buildIwdOpcodes } from "./plugins/IWDOpcodes/IWDOpcodes.js";
import { PROImporter } from "./plugins/PROImporter/PROImporter.js";
import { buildPstOpcodes } from "./plugins/PSTOpcodes/PSTOpcodes.js";
// STO decode lives in the engine plugin (Phase 2 core-mirror-gemrb), not @grb/core.
// The movie players (VLC/MVE/BIK) declare their PLUGIN_RESOURCE types when their module is
// imported — upstream's dynamic plugin load has no dynamic equivalent here, so the shipped
// players are always present (plugins/VLCPlayer/VLCPlayer.cpp:159–161, MVEPlayer.cpp:450,
// BIKPlayer.cpp:1468). Their decoders stay lazy: a player only touches the movie on Import.
import "./plugins/BIKPlayer/BIKPlayer.js";
import "./plugins/MVEPlayer/MVEPlayer.js";
import "./plugins/VLCPlayer/VLCPlayer.js";
import { parseSto } from "@gemrb-js/formats/plugins/STOImporter/STOImporter.js";
import { parseTlkSync, TLKImporter } from "@gemrb-js/formats/plugins/TLKImporter/TLKImporter.js";
import { TlkOverride } from "@gemrb-js/formats/plugins/TLKImporter/TlkOverride.js";
import { loadTtfFont } from "@gemrb-js/formats/plugins/TTFImporter/TTFFontManager.js";
import {
	getDoorIndices,
	getTileMap,
	overlayCellCounts,
	parseWed,
} from "@gemrb-js/formats/plugins/WEDImporter/WEDImporter.js";
import { buildWorldMapArray, parseWmp } from "@gemrb-js/formats/plugins/WMPImporter/WMPImporter.js";

const upper = (ref) => String(ref ?? "").toUpperCase();
const resref = (name) =>
	String(name ?? "")
		.slice(0, 8)
		.toLowerCase();

/**
 * The one text encoding (Interface::LoadEncoding, Interface.cpp:1611–1634): every EE game type
 * is UTF-8 by game-type suffix (:1613–1617), a classic install reads `config.Encoding`'s table
 * — the same vendored `unhardcoded/shared` INI LoadEncoding opens through the mount
 * (`unhardcoded/shared/{chinese,japanese,korean}.ini`) — and otherwise keeps `EncodingStruct`'s
 * ISO-8859-1 default (StringConversion.h:13–18). Boot's TLK cache and every importer ask this
 * one function, so a bg2ee-shaped guess and a TLK-path heuristic cannot disagree again (r2055).
 * A missing table is LoadEncoding's own silent `false` (:1620–1622); boot logs that at the
 * caller (:492–494) when a non-default encoding was requested.
 * @param {string} gameType `bg2`, `bg2ee`, `iwd2`, `pst`, `bgee`, `iwdee`, …
 * @param {string} [encoding] `config.Encoding` (`default` when unset)
 * @returns {string} a decoder label (`UTF-8`, `ISO-8859-1`, `EUCKR`, `GBK`, `SJIS`, `BIG5`)
 */
export function textEncodingLabelFor(gameType, encoding = "default") {
	if (String(gameType).slice(-2) === "ee") return "UTF-8"; // Interface.cpp:1614–1618
	const table = UNHARDCODED_SHARED[`${String(encoding ?? "default")}.ini`];
	if (typeof table === "string") {
		return parseIni(table).getKeyAsString("encoding", "TLKEncoding", "ISO-8859-1");
	}
	return "ISO-8859-1"; // EncodingStruct default
}

/**
 * dialog.tlk string access, read synchronously on first use and memoised (TLKImporter::GetString
 * reads its FileStream on demand). `prefetchString` is the same read behind a promise for hosts
 * that still await.
 */
export function createTlkStringCache(
	filesystem,
	{ logger = mainLogger, languagePath = "lang/en_US", textEncoding = null, memoLimit = 4096 } = {},
) {
	const strings = new Map();
	const soundRefs = new Map();
	const entryFlags = new Map(); // the TLK entry type bits (1 text, 2 sound, 4 tokens)
	// PORT ADDITION (rule 21): upstream's TLKImporter caches nothing (TLKImporter.cpp:381–447
	// re-reads the table per call), so the memo is our convenience — and it must be bounded, or
	// every strref the game ever shows is retained for the session (wave-17 S1-05). Past the cap
	// the oldest strref is dropped and simply re-read on its next use.
	const TLK_MEMO_LIMIT = Math.max(1, memoLimit);
	function remember(map, key, value) {
		map.set(key, value);
		if (map.size > TLK_MEMO_LIMIT) map.delete(map.keys().next().value);
		return value;
	}
	// GemRB Interface.cpp:500–512: try <root>/dialog.tlk, then
	// <root>/<config.GameLanguagePath>/dialog.tlk — the EE multi-language
	// deployment. r1648 W10-SVC-1: the language dir used to be hardcoded to
	// `lang/en_US`, so any non-English install booted with no TLK at all and
	// therefore empty text for every string in the game. The charset is not a
	// property of the path: it is `Interface::TLKEncoding`, which LoadEncoding
	// fills (Interface.cpp:1611–1634), so boot passes that law in
	// (`textEncoding`, r2055). A standalone cache (tests, previews) keeps the
	// classic default when the caller names none.
	// The TLK is opened/parsed once and shared across all strref reads.
	let tlk;
	/** Where a talk table may be. The one of an expansion holds the texts of the game too (ADDON-1). */
	function talkTables(name) {
		const localized = `${languagePath.replace(/\/+$/u, "")}/${name}`;
		return [...addOnFolders("").map((folder) => `${folder}/${localized}`), name, localized];
	}
	function loadTlk() {
		if (tlk !== undefined) return tlk;
		tlk = null; // missing/invalid TLK degrades to empty strings
		const encoding =
			typeof textEncoding === "function" ? textEncoding() : (textEncoding ?? "windows-1252");
		for (const path of talkTables("dialog.tlk")) {
			let file;
			try {
				file = filesystem.openSync(path);
			} catch (err) {
				// rule-12 marked port addition (deliberate layout probe): classic root TLK absent → EE layout
				logTo(logger, LOG_LEVEL.DEBUG, "boot", `TLK probe ${path}: ${err?.message ?? err}`);
				continue;
			}
			try {
				tlk = parseTlkSync(file, { encoding });
				break;
			} catch (err) {
				file.close?.(); // invalid TLK: don't leak the handle
				// rule-12 marked port addition: invalid TLK at this path, trying the next
				logTo(
					logger,
					LOG_LEVEL.DEBUG,
					"boot",
					`TLK parse failed {}: {}`,
					path,
					err?.message ?? err,
				);
			}
		}
		if (!tlk) {
			// Interface.cpp:510–512 — upstream ThrowException("Cannot find
			// Dialog.tlk."). The port degrades to empty strings instead of
			// aborting the boot, but says so loudly (rule 12): every string in
			// the game reads as "" from here on.
			logTo(
				logger,
				LOG_LEVEL.ERROR,
				"boot",
				`no dialog.tlk found (tried dialog.tlk and ${languagePath}/dialog.tlk) — every game string will be empty`,
			);
		}
		return tlk;
	}
	function getString(strref) {
		if (strings.has(strref)) return strings.get(strref);
		let text = "";
		let soundRef = "";
		const t = loadTlk();
		if (t) {
			const entry = t.getEntrySync(strref);
			if (entry) soundRef = entry.soundRef ?? "";
			if (entry) remember(entryFlags, strref, entry.flags);
			text = t.getStringSync(strref) ?? "";
		}
		// a voice line without words, such as a grunt, misses nothing (BG2:EE has 1,545)
		if (!text && !soundRef && strref > 0 && strref < 0xffffffff) {
			logger.warning("TLK", "missing text strref {} (dialog.tlk)", strref);
		}
		remember(strings, strref, text);
		remember(soundRefs, strref, soundRef);
		return text;
	}
	// --- alternate (female) talk table, dialogf.tlk (Interface.cpp:518–538) -------
	// TLKImporter::HasAltTLK (:426–430) is "the language id is not 0", i.e. every
	// localised install has one; English (0) has none. The ALTREF bit
	// (strref & 0x0100000) routes a lookup here (Interface.getString, :1367–1372).
	const altStrings = new Map();
	let altTlk; // undefined = not probed, null = absent
	function loadAltTlk() {
		if (altTlk !== undefined) return altTlk;
		altTlk = null;
		const main = loadTlk();
		if (!main?.language) return altTlk; // HasAltTLK() is false for English
		logTo(logger, LOG_LEVEL.MESSAGE, "Core", "Loading DialogF.tlk file...");
		const encoding =
			typeof textEncoding === "function" ? textEncoding() : (textEncoding ?? "windows-1252");
		for (const path of talkTables("dialogf.tlk")) {
			let file;
			try {
				file = filesystem.openSync(path);
			} catch (err) {
				// rule-12 marked port addition (deliberate layout probe)
				logTo(logger, LOG_LEVEL.DEBUG, "boot", `DialogF probe ${path}: ${err?.message ?? err}`);
				continue;
			}
			try {
				altTlk = parseTlkSync(file, { encoding });
				break;
			} catch (err) {
				file.close?.();
				logTo(
					logger,
					LOG_LEVEL.DEBUG,
					"boot",
					`DialogF parse failed {}: {}`,
					path,
					err?.message ?? err,
				);
			}
		}
		if (!altTlk) {
			// Interface.cpp:524–529 — upstream keeps going on the main table, loudly.
			logTo(
				logger,
				LOG_LEVEL.ERROR,
				"Core",
				"Cannot find DialogF.tlk. Let us know which translation you are using.",
			);
			logTo(
				logger,
				LOG_LEVEL.ERROR,
				"Core",
				"Falling back to main TLK file, so female text may be wrong!",
			);
		}
		return altTlk;
	}
	/** HasAltTLK + a usable alt table (the fallback keeps the main one). */
	function hasAltTlk() {
		return Boolean(loadAltTlk());
	}
	/** The alternate table's text (a StringMgr lookup: no token resolution). */
	function getString2(strref) {
		if (altStrings.has(strref)) return altStrings.get(strref);
		let text = "";
		const t = loadAltTlk();
		if (t) text = t.getStringSync(strref) ?? "";
		if (!text && strref > 0 && strref < 0xffffffff && !t?.getEntrySync(strref)?.soundRef) {
			logger.warning("TLK", "missing text strref {} (dialogf.tlk)", strref);
		}
		remember(altStrings, strref, text);
		return text;
	}
	return {
		prefetchString: async (strref) => getString(strref),
		getString,
		getString2,
		hasAltTlk,
		/** TLKImporter.cpp:83 — the opened dialog.tlk's language word (`Language`). */
		getLanguage: () => loadTlk()?.language ?? 0,
		/** Raw TLK entry header and text (TLKImporter.cpp:381–399,432–447). */
		getEntry: (strref) => {
			const text = getString(strref);
			if (!entryFlags.has(strref)) return null;
			return { text, flags: entryFlags.get(strref), soundRef: soundRefs.get(strref) };
		},
		getSoundRef: (strref) => {
			if (!soundRefs.has(strref)) getString(strref);
			return soundRefs.get(strref) ?? "";
		},
		/** PORT ADDITION (rule 21): the memo sizes, so the bound is pin-able and observable. */
		cacheSizes: () => ({
			strings: strings.size,
			soundRefs: soundRefs.size,
			entryFlags: entryFlags.size,
			altStrings: altStrings.size,
			limit: TLK_MEMO_LIMIT,
		}),
	};
}

/** JSON-friendly reference to a scriptable for log payloads (never the live object). */
export function logRef(scr) {
	if (!scr) return null;
	return {
		name: scr.getScriptName?.() || scr.creResRef || scr.getName?.() || "unknown",
		id: scr.getGlobalID?.(),
		area: scr.getCurrentArea?.()?.getScriptName?.() ?? null,
	};
}
const refName = (scr) => logRef(scr)?.name ?? "-";

/**
 * Project the structured onDebugEvent seam into the log (mechanics/runtime/logging.md):
 * each event type → (level, owner, message, data). attack-roll and damage are
 * not here — Actor.js logs them at the upstream Log(COMBAT, "Attack"/"Actor")
 * sites (Actor.cpp:7542–7704, 4604).
 */
export function logDebugEvent(logger, event) {
	const L = LOG_LEVEL;
	switch (event?.type) {
		case "door":
			return logTo(
				logger,
				L.MESSAGE,
				"Door",
				`${refName(event.door)} ${event.open ? "opened" : "closed"}`,
				{
					door: logRef(event.door),
					open: event.open,
				},
			);
		case "door-lock":
			return logTo(
				logger,
				L.MESSAGE,
				"Door",
				`${refName(event.door)} ${event.locked ? "locked" : "unlocked"}`,
				{
					door: logRef(event.door),
					locked: event.locked,
				},
			);
		case "region-click":
		case "region-enter":
			return logTo(
				logger,
				L.MESSAGE,
				"InfoPoint",
				`${event.type} ${refName(event.region)} by ${refName(event.actor)}`,
				{
					region: logRef(event.region),
					actor: logRef(event.actor),
				},
			);
		case "travel-unavailable":
			return logTo(logger, L.MESSAGE, "Map", `destination ${event.area} not loaded yet — loading`, {
				category: "travel",
				area: event.area,
				actor: logRef(event.actor),
			});
		case "script-travel-failed":
			return logTo(logger, L.WARNING, "GSUtils", `scripted area transfer to ${event.area} failed`, {
				category: "travel",
				area: event.area,
				actor: logRef(event.actor),
			});
		case "actor-area-changed":
			return logTo(
				logger,
				L.MESSAGE,
				"Map",
				`${refName(event.actor)} moved ${event.source?.getScriptName?.() ?? "?"} → ${event.destination?.getScriptName?.() ?? "?"}`,
				{
					actor: logRef(event.actor),
					from: event.source?.getScriptName?.() ?? null,
					to: event.destination?.getScriptName?.() ?? null,
				},
			);
		case "party-joined":
			return logTo(
				logger,
				L.MESSAGE,
				"Party",
				`${refName(event.actor)} joined (slot ${event.slot})`,
				{
					actor: logRef(event.actor),
					slot: event.slot,
				},
			);
		case "party-left":
			return logTo(logger, L.MESSAGE, "Party", `${refName(event.actor)} left`, {
				actor: logRef(event.actor),
			});
		default:
			return false;
	}
}

/** Project DialogHandler's GUI events into the log (owner DialogHandler, category dialog). */
export function logDialogEvent(logger, ev, handler) {
	const L = LOG_LEVEL;
	const dlg = handler?.dlg?.resRef ?? null;
	switch (ev?.type) {
		case "state":
			return logTo(
				logger,
				L.MESSAGE,
				"DialogHandler",
				`${dlg ?? "dialog"} state ${ev.index} with ${refName(ev.target)}`,
				{
					dialog: dlg,
					state: ev.index,
					target: logRef(ev.target),
				},
			);
		case "line":
			return logTo(
				logger,
				L.DEBUG,
				"DialogHandler",
				`${ev.reply ? "reply" : "line"} #${ev.strRef} by ${refName(ev.entity)}`,
				{
					dialog: dlg,
					strRef: ev.strRef,
					reply: ev.reply,
					entity: logRef(ev.entity),
				},
			);
		case "options":
			return logTo(logger, L.DEBUG, "DialogHandler", `${ev.options?.length ?? 0} options`, {
				dialog: dlg,
				options: ev.options?.map(({ index, strRef }) => ({ index, strRef })),
			});
		case "ended":
			return logTo(logger, L.MESSAGE, "DialogHandler", `${dlg ?? "dialog"} ended`, { dialog: dlg });
		default:
			return false;
	}
}

/**
 * Log every StoreSession transaction (the port's GUISTORE.py role): Store owner
 * for trade, Steal owner for StealPressed. Failures (`ok:false`) are warnings
 * with their reason, so nothing a store refuses passes silently.
 */
export function logStoreSession(logger, ref, session) {
	for (const op of [
		"buy",
		"sell",
		"sellSelected",
		"steal",
		"identify",
		"rentRoom",
		"buyDrink",
		"buyCure",
	]) {
		const fn = session[op];
		if (typeof fn !== "function") continue;
		session[op] = (...args) => {
			const res = fn.apply(session, args);
			const owner = op === "steal" ? "Steal" : "Store";
			const who = args[0] && typeof args[0] === "object" ? refName(args[0]) : null;
			const level = res?.ok
				? LOG_LEVEL.MESSAGE
				: res?.reason === "caught"
					? LOG_LEVEL.MESSAGE
					: LOG_LEVEL.WARNING;
			logTo(
				logger,
				level,
				owner,
				`${ref} ${op}(${args.filter((a) => typeof a !== "object").join(", ")})${who ? ` by ${who}` : ""}: ${res?.ok ? "ok" : `failed (${res?.reason})`}`,
				{
					store: ref,
					op,
					args: args.map((a) => (a && typeof a === "object" ? logRef(a) : a)),
					result: res,
				},
			);
			return res;
		};
	}
	return session;
}

/**
 * Read one music file through the filesystem adapter. The adapter contract throws ENOENT
 * (`@gemrb-js/platform-node/filesystem.js`), so an unreadable track must be a logged miss, never
 * an exception that aborts the track load (r1739, wave-13 S1-20; rule 12).
 * @returns {Uint8Array|null} the file's bytes, or null when it could not be read
 */
export function readMusicBytes(filesystem, logger, path) {
	try {
		const f = filesystem.openSync(path);
		return f.readSync(0, f.size); // the FILE's size, not the VFS's
	} catch (err) {
		logTo(
			logger,
			LOG_LEVEL.ERROR,
			"MUSImporter",
			`open music file ${path}: ${err?.message ?? err}`,
		);
		return null;
	}
}

/**
 * Parsed-resource cache over the synchronous ResourceManager facade. GemRB reads every
 * resource on first use (GameData::GetResourceStream → ResourceManager::GetResourceStream,
 * ResourceManager.cpp:166) and keeps parsed objects in GameData's caches (ItemCache/SpellCache…);
 * `peek*` is exactly that: load on a miss, then memoise (null for a missing/bad resource).
 * `prefetch*` are async wrappers of the same loads, kept for hosts that still `await`.
 */
/** The currently booted engine's resource cache. Upstream owns one Interface (and its
 * resource caches) per process; when a host/test boots again in the same process, the
 * previous boot's memoized bytes are released so they stay collectable (memory law for
 * repeated in-process boots; see decisions.md r1622). */
let activeResourceCache = null;

export function createResourceCache(
	scheduler,
	{
		logger = mainLogger,
		compression,
		getMilliseconds = null,
		// gemrb.ini feature table (Interface::HasFeature). The ARE decode needs it for the info
		// points' INFOPOINT_DIALOGS tail (AREImporter.cpp:598–603); default to the canonical store,
		// which bootEngine fills after the cache exists.
		hasFeature = interfaceHasFeature,
		// GameCheck's game type (bg2/bg2ee/iwd2/pst/…): the SBGLOB scrollbar template picks its
		// BAM and frame order per game (GUIClasses.py:15–39, r2208 R20-S6-02).
		gameType = "",
	} = {},
) {
	const tables = new Map();
	const parsed = new Map(); // `${type}:${REF}` -> parsed object | null
	const areas = new Map(); // REF -> { name, header, entities } | null
	const searchmaps = new Map(); // REF -> parsed searchmap | null (host-supplied)
	const ids = new Map(); // REF -> parsed IdsTable | null
	const pros = new Map(); // REF -> { bytes, name } | null (raw PRO for the sync importer)
	const bcs = new Map(); // REF + script format -> Uint8Array | null
	const dlgs = new Map(); // REF -> { bytes, name } | null
	const vvcs = new Map(); // REF -> Uint8Array | null
	const bamFactories = new Map(); // REF -> AnimationFactory | null
	let bamFactoryResolver = null;
	const type2da = extToType("2da");
	const typeIds = extToType("ids");
	const typePro = extToType("pro");
	const typeBcs = extToType("bcs");
	const typeDlg = extToType("dlg");
	const typeVvc = extToType("vvc");

	/**
	 * Port addition (memory law, decisions.md r1622/r1739): every memo map is bounded.
	 * GemRB keeps one Interface per process with no eviction; a long session here would
	 * hold every area's parsed objects forever. Each map evicts its oldest key past the
	 * cap — the same object is simply re-read on the next miss (the loaders are pure
	 * over the resource bytes, so an eviction costs one read, never correctness).
	 */
	const MEMO_LIMIT = 512;
	function remember(map, key, value, limit = MEMO_LIMIT) {
		map.set(key, value);
		if (map.size <= limit) return value;
		const oldest = map.keys().next().value;
		map.delete(oldest);
		logger.debug("Boot", "memo: evicted {} (limit {})", String(oldest), limit);
		return value;
	}

	/** Memoised sync load; a throwing loader logs once and caches null. */
	function memo(map, key, what, load, silent = false) {
		if (map.has(key)) return map.get(key);
		let entry = null;
		let threw = false;
		try {
			entry = load() ?? null;
		} catch (err) {
			threw = true;
			logger.warning("Boot", "{} {} could not be loaded: {}", what, key, err?.message ?? err);
		}
		// A resource the engine asked for and did not get is never silent
		// (ResourceManager.cpp:161 "Couldn't find '{}.{}'." when not silent). Tables
		// and IDS are often optional probes (GameData::LoadTable(silent)), so they
		// report at MESSAGE; content (BAM/VVC/ITM/SPL/CRE/DLG/BCS/…) at WARNING.
		// memo caches, so each key reports once.
		// a silent probe (GetResourceStream(…, silent), e.g. ResolveRandomItem's GetItem) logs nothing
		if (entry === null && !threw && !silent) {
			const optional = what === "table" || what === "IDS";
			logTo(
				logger,
				optional ? LOG_LEVEL.MESSAGE : LOG_LEVEL.WARNING,
				"ResourceManager",
				`Couldn't find ${what} '${String(key).replace(/^[a-z0-9]+:/, "")}'.`,
			);
		}
		remember(map, key, entry, what === "table" || what === "IDS" ? 256 : MEMO_LIMIT);
		return entry;
	}
	const isNone = (key) => !key || key === "NONE";
	const objParser = (fn) => (bytes, name) => fn({ bytes, name });

	function loadTable(ref) {
		const key = upper(ref);
		return memo(tables, key, "table", () => {
			const text = scheduler.getTextSync(key, type2da);
			return text ? parse2da(text, key) : null;
		});
	}

	function loadParsed(ref, ext, parser, silent = false) {
		const key = upper(ref);
		if (isNone(key)) return null;
		return memo(
			parsed,
			`${ext}:${key}`,
			ext,
			() => {
				const bytes = scheduler.getBytesSync(key, extToType(ext));
				return bytes ? parser(bytes, key) : null;
			},
			silent,
		);
	}
	const loadItem = (ref, silent) => loadParsed(ref, "itm", objParser(parseItm), silent);
	const loadSpell = (ref) => loadParsed(ref, "spl", objParser(parseSpl));
	const loadStore = (ref) => loadParsed(ref, "sto", objParser(parseSto));
	const loadEffect = (ref) => loadParsed(ref, "eff", (bytes, name) => parseEff(bytes, name));
	const loadCreature = (ref) => loadParsed(ref, "cre", objParser(parseCre));

	// GameScript.cpp:1816–1857 — CacheScript reads BS for player AI, BCS otherwise.
	function loadBcs(ref, type = typeBcs) {
		const key = upper(ref);
		if (isNone(key)) return null;
		const format = type === SClassID.IE_BS_CLASS_ID ? "BS" : "BCS";
		return memo(bcs, `${key}.${format}`, format, () => scheduler.getBytesSync(key, type));
	}

	// DLG dialog trees: raw records for the sync importDialog (DialogHandler's loadDialog seam).
	function loadDlg(ref) {
		const key = upper(ref);
		if (isNone(key)) return null;
		return memo(dlgs, key, "DLG", () => {
			const bytes = scheduler.getBytesSync(key, typeDlg);
			return bytes ? { bytes, name: key } : null;
		});
	}

	// VVC visual effects + their BAM animation factories (GameData::GetScriptedAnimation,
	// GameData.cpp:239–257). VVC bytes parse via ScriptedAnimation.loadVVC; the BAM
	// factory expands the referenced animation cycles.
	function loadVvc(ref) {
		const key = upper(ref);
		if (isNone(key)) return null;
		return memo(vvcs, key, "VVC", () => scheduler.getBytesSync(key, typeVvc));
	}

	// WED/TIS for the TileMap (AREImporter::GetMap → WEDImporter::GetTileMap). Read on
	// first use like every resource (ResourceManager::GetResourceStream).
	const weds = new Map();
	const tilesets = new Map();
	function loadWed(ref) {
		const key = upper(ref);
		return memo(weds, key, "WED", () => {
			const bytes = scheduler.getBytesSync(key, extToType("wed"));
			return bytes ? parseWed({ name: key, bytes }) : null;
		});
	}
	function existsTis(ref) {
		const key = upper(ref);
		if (tilesets.has(key)) return tilesets.get(key) !== null;
		return Boolean(scheduler.getBytesSync(key, extToType("tis")));
	}
	function loadTis(ref) {
		const key = upper(ref);
		return memo(tilesets, key, "TIS", () => {
			const bytes = scheduler.getBytesSync(key, extToType("tis"));
			if (!bytes) return null;
			// One decoder for both caches (r1702 J5): TISImporter::Open:44–48 reads an EE
			// game's headerless (BIF-sliced) tilesets as PVRZ refs, and GetTilePVR's page
			// rules — including the missing-page log and its dedup key — live in
			// core/Resources/tilesets.js, not a second copy here.
			return decodeTileset({
				name: key,
				bytes,
				getPage: (pageName) => scheduler.getBytesSync(pageName, extToType("pvrz")),
				hasFeature,
				logger,
				compression,
			});
		});
	}

	// r2303 (IWE-2, port addition): the game's oversized GUI art (GUI_ART_SCALE_BY_TYPE).
	const guiArtScale = GUI_ART_SCALE_BY_TYPE[gameType] ?? null;
	const scaledGuiArt = new WeakSet(); // factories already scaled; weak, so never a leak
	const guiArtWarned = new Set(); // bounded by the scale table's few keys
	function scaleGuiArt(key, factory) {
		const ratio = guiArtScale?.[key];
		if (!ratio || !factory || scaledGuiArt.has(factory)) return factory;
		if (!VideoDriver) {
			// Headless consumers without a video driver keep the native frames.
			if (!guiArtWarned.has(key)) {
				guiArtWarned.add(key);
				Log(
					LogLevel.WARNING,
					"ResourceCache",
					"{}: no video driver, GUI art stays at native size",
					key,
				);
			}
			return factory;
		}
		if (factory.scaleFramesDown(ratio, VideoDriver)) scaledGuiArt.add(factory);
		return factory;
	}

	function loadBamFactory(ref) {
		const key = upper(ref);
		if (isNone(key)) return null;
		// Once GameData exists, its Factory is the canonical BAM registry
		// (GameData.cpp:310–328). The fallback serves standalone cache consumers.
		if (bamFactoryResolver) return scaleGuiArt(key, bamFactoryResolver(key));
		return scaleGuiArt(key, loadBamFactoryUncached(key));
	}

	function loadBamFactoryUncached(key) {
		return memo(bamFactories, key, "BAM", () => {
			const bytes = scheduler.getBytesSync(key, extToType("bam"));
			if (!bytes) return null;
			const bam = parseBamSync({ name: key, bytes }, { compression, scheduler });
			const factory = bam.getAnimationFactory({
				logger,
				getMilliseconds: getMilliseconds ?? undefined,
			});
			factory.bam = bam; // host renders pixels through this
			return factory;
		});
	}

	function loadMosSprite(ref) {
		const key = upper(ref);
		if (isNone(key)) return null;
		return memo(parsed, `mos:${key}`, "MOS", () => {
			const bytes = scheduler.getBytesSync(key, extToType("mos"));
			if (!bytes) return null;
			return parseMosSync({ name: key, bytes }, { compression, scheduler }).getSprite2D();
		});
	}

	function loadBamFont(ref, background = false) {
		const key = upper(ref);
		if (isNone(key)) return null;
		// BAMFontManager.cpp:34–100: resolve the font through its animation factory.
		return memo(
			parsed,
			`font:${key}:${background}`,
			"font",
			() =>
				loadBamFontFromFactory(
					loadBamFactory(key),
					key,
					background,
					key.startsWith("STATES") ? stateIconSprites() : null,
				),
			true,
		);
	}

	/** The effect icons the Enhanced Editions keep as files, by their character (STATEICON-1). */
	function stateIconSprites() {
		const table = gameDataRef?.loadTable("statdesc", true);
		const icons = new Map();
		const column = table?.getColumnIndex("BAM_FILE") ?? -1;
		if (column < 0) return icons; // the classic games: every icon is in the sheet
		for (let row = 0; row < table.getRowCount(); row++) {
			const state = Number(table.getRowName(row));
			const ref = table.queryField(row, column);
			if (state < FIRST_FILE_STATE || /^\**$/.test(ref)) continue;
			if (table.queryFieldSigned(row, 0) < 0) continue; // 193: no text, and BDMAREK is not shipped
			const sprite = loadBamFactory(ref)?.getFrame(0, 0);
			if (sprite) icons.set(stateGlyph(state), sprite);
			else logger.debug("Boot", "effect {} has no icon: {} is missing", state, ref);
		}
		return icons;
	}

	// A CreateVisualEffect ref is a VVC (whose header names its BAM at offset 8) or,
	// failing that, a BAM factory of the same name (GameData.cpp:243–251).
	function loadVvcEffect(ref) {
		const key = upper(ref);
		if (isNone(key)) return;
		const bytes = loadVvc(key);
		if (bytes && bytes.length >= 16) {
			const animRef = String.fromCharCode(...bytes.slice(8, 16))
				.replace(/\0.*$/, "")
				.trim();
			if (animRef && upper(animRef) !== "NONE") loadBamFactory(animRef);
		} else {
			loadBamFactory(key);
		}
	}

	function loadArea(ref) {
		const key = upper(ref);
		return memo(areas, key, "area", () => {
			const bytes = scheduler.getBytesSync(key, extToType("are"));
			if (!bytes) return null;
			// AREImporter.cpp:346–348 — AUTOMAP_INI (PST) adds one header dword
			const header = parseAre({ name: key, bytes }, { hasFeature });
			// AREImporter.cpp:598–603 — INFOPOINT_DIALOGS (PST, BG2:EE) adds the info points' talk
			// position and dialog fields.
			const entities = parseAreEntities(bytes, header, { hasFeature });
			for (const e of entities.actors ?? []) {
				if (!e.embedded) continue;
				// AREImporter::GetActor:1107–1111: an unreadable embedded CRE (e.g. OH8100's
				// "Lounge Guard 1": offset set, size 0) logs an error and skips that actor;
				// it must not fail the whole area.
				try {
					e.embeddedCreature = parseCre({
						name: `${key}:${e.name}`,
						bytes: actorCreBytes(bytes, e),
					});
				} catch (err) {
					e.embeddedCreature = null;
					logger.error(
						"AREImporter",
						"Couldn't read actor: {}! ({})",
						e.creResRef,
						err?.message ?? err,
					);
				}
			}
			logger.message(
				"Boot",
				"area {} parsed: {} actors, {} doors, {} containers, {} regions, {} spawn points",
				key,
				entities.actors?.length ?? 0,
				entities.doors?.length ?? 0,
				entities.containers?.length ?? 0,
				entities.infoPoints?.length ?? 0,
				entities.spawnPoints?.length ?? 0,
			);
			return { name: key, header, entities };
		});
	}

	const IDS_TEXT = new TextDecoder("windows-1252", { fatal: false });
	function loadIds(ref) {
		const key = upper(ref);
		return memo(ids, key, "IDS", () => {
			// IDSImporter::Open (IDSImporter.cpp) reads an empty stream as an empty table,
			// so only a missing resource is null (BG2EE ships an empty gemtrig.ids).
			const bytes = scheduler.getBytesSync(key, typeIds);
			return bytes ? parseIds(IDS_TEXT.decode(bytes), key) : null;
		});
	}

	function loadPro(ref) {
		const key = upper(ref);
		return memo(pros, key, "PRO", () => {
			const bytes = scheduler.getBytesSync(key, typePro);
			return bytes ? { bytes, name: key } : null;
		});
	}

	// avatars/stances/bloodclr ladder (CharAnimations.cpp:70 LoadTable("avatars")):
	// game overrides first, else GemRB's vendored unhardcoded tables (search path order).
	let avatarRows = null;
	// The GameData this cache serves (attached right after it is constructed). `dispose()`
	// runs on the *next* boot from `activeResourceCache`, where no boot-local reaches the
	// previous GameData, so the cache holds it (CACHE-27-F2, r2117).
	let gameDataRef = null;
	function loadAvatarRows() {
		if (avatarRows) return avatarRows;
		const texts = {};
		for (const [prop, ref] of [
			["avatarsText", "AVATARS"],
			["stancesText", "STANCES"],
			["bloodclrText", "BLOODCLR"],
			["walksndText", "WALKSND"],
			["shadowsText", "SHADOWS"],
			["wingbuffText", "WINGBUFF"],
		]) {
			const text = scheduler.getTextSync(ref, type2da);
			if (text) texts[prop] = text;
		}
		// CharAnimations.cpp:96–108 — resdata.ini (PST) / sounds.ini (IWD family) supplies
		// per-row walkscale/runscale/bestiary, keyed by the pre-sort avatars.2da row
		// index; parse it here like Interface.cpp:1128–1137 does (w9 A2).
		let resdata = null;
		if (hasFeature(GFFlags.RESDATA_INI) || hasFeature(GFFlags.SOUNDS_INI)) {
			const resName = hasFeature(GFFlags.RESDATA_INI) ? "resdata" : "sounds";
			const resText = scheduler.getTextSync(`${resName}.ini`, extToType("ini"));
			if (resText) resdata = parseIni(resText);
		}
		avatarRows = avatarTablesFromUnhardcoded({ ...texts, resdata });
		return avatarRows;
	}

	return {
		scheduler,
		compression,
		prefetchTable: async (ref) => loadTable(ref),
		peekTable: loadTable,
		prefetchAvatarTables: async () => loadAvatarRows(),
		peekAvatarRows: loadAvatarRows,
		prefetchArea: async (ref) => {
			const key = upper(ref);
			// ResourceManager.cpp:166 reads again on a new request. An explicit
			// preparation can follow a transient miss on the platform filesystem.
			if (areas.get(key) === null) areas.delete(key);
			return loadArea(key);
		},
		peekArea: loadArea,
		/** Forget a parsed resource so the next read sees the file written to CachePath. */
		forgetParsed(ref, ext) {
			const key = upper(ref);
			if (ext === "are") {
				areas.delete(key);
				searchmaps.delete(key);
			} else {
				parsed.delete(`${ext}:${key}`);
			}
		},
		/** `delete map` (Game.cpp:820) — DelMap destroys the Map and, with it, its TileMap: the
		 * WED and every TIS it references (the TileMap overlays hold the decoded tilesets).
		 * This cache outlives one map, so the Map's terrain has to be released by name; the
		 * item/spell/BAM memos stay, because upstream's GameData caches persist too. No log:
		 * a successful teardown is not a refusal (rule 12 covers failures). */
		forgetMapTerrain(map) {
			const wedName = upper(map?.WEDResRef ?? "");
			if (!wedName) return;
			const wed = weds.get(wedName) ?? null;
			// Night terrain is read under `{wed:.7}N` (AREImporter.cpp:361–422).
			for (const ref of [wedName, `${wedName.slice(0, 7)}N`]) weds.delete(upper(ref));
			for (const overlay of wed?.overlays ?? []) {
				if (overlay.tileset) tilesets.delete(upper(overlay.tileset));
			}
		},
		clearSavedResourceLookups() {
			areas.clear();
			searchmaps.clear();
			for (const key of parsed.keys()) if (key.startsWith("sto:")) parsed.delete(key);
		},
		/** Port addition (rule 12/16 support): drop every memoized resource of this boot.
		 * Hosts/tests that boot repeatedly in one process call this on teardown so the
		 * decoded bytes (BCS/DLG/PRO/VVC raw, TIS/PVRZ pages, parsed tables) are
		 * collectable; upstream's process-per-run model never needs it. */
		dispose() {
			for (const m of [
				tables,
				parsed,
				areas,
				searchmaps,
				ids,
				pros,
				bcs,
				dlgs,
				vvcs,
				bamFactories,
				weds,
				tilesets,
			])
				m.clear();
			avatarRows = null;
			// GameData::factory (Factory.h:24,29, `AddFactoryObject`/`GetFactoryObject` over `fobjects`) memoises one
			// object per distinct BAM/BMP, and upstream never releases it because the process ends.
			// The port re-boots in one page, so the teardown must let go: measured on BG2:EE after
			// a 40-area sweep, 182 AnimationFactory objects were still reachable here holding 55 MB
			// heap + 115 MB of ArrayBuffers, and `dispose()` did not touch them
			// (CACHE-27-F2, r2117). The `bamFactories` memo above only bounds the layer in front.
			if (gameDataRef?.factory?.fobjects?.length) gameDataRef.factory.fobjects.length = 0;
			gameDataRef = null;
		},
		/** Port addition (rule 12/16 support): hand `dispose()` the GameData whose Factory
		 * (`GameData.h:239`) holds every BAM/BMP factory object of this boot. */
		attachGameData(gd) {
			gameDataRef = gd ?? null;
		},
		setSearchmap: (ref, sm) => remember(searchmaps, upper(ref), sm ?? null),
		// The host may install the searchmap it composed with the floor (night variant);
		// otherwise it is read on first use like AREImporter::GetMap does (day map).
		peekSearchmap: (ref) => {
			const key = upper(ref);
			if (searchmaps.has(key)) return searchmaps.get(key);
			const record = loadArea(key);
			const sm = record
				? loadAreaSearchmap({
						scheduler,
						ref: key,
						wedName: record.header.wedResRef || key,
						logger,
						// PathFinderCosts (AREImporter.cpp:60–102): terrain.2da through the boot's
						// own table cache. `gameData` is constructed later in boot (const TDZ) and
						// this cache populates the starting area before that line runs.
						loadTable: (name) => loadTable(name),
					})
				: null;
			remember(searchmaps, key, sm);
			return sm;
		},
		/** Port addition (rule 21 observability, CACHE-27-F5): the memo caps this boot enforces,
		 * so a test can prove the bound instead of counting reads. `MEMO_LIMIT` is the per-map
		 * cap above (`remember`); the returned sizes are live. */
		memoSizes: () => ({
			tables: tables.size,
			parsed: parsed.size,
			areas: areas.size,
			searchmaps: searchmaps.size,
			ids: ids.size,
			pros: pros.size,
			bcs: bcs.size,
			dlgs: dlgs.size,
			vvcs: vvcs.size,
			bamFactories: bamFactories.size,
			weds: weds.size,
			tilesets: tilesets.size,
			limit: MEMO_LIMIT,
		}),
		prefetchItem: async (ref) => loadItem(ref),
		peekItem: loadItem,
		prefetchSpell: async (ref) => loadSpell(ref),
		peekSpell: loadSpell,
		prefetchStore: async (ref) => loadStore(ref),
		peekStore: loadStore,
		prefetchEffect: async (ref) => loadEffect(ref),
		peekEffect: loadEffect,
		prefetchCreature: async (ref) => loadCreature(ref),
		// creature dependencies (scripts, dialog, items, spells) load on first use now
		prefetchCreatureDependencies: async (parsedCre) => parsedCre,
		peekCreature: loadCreature,
		prefetchIds: async (ref) => loadIds(ref),
		peekIds: loadIds,
		prefetchPro: async (ref) => loadPro(ref),
		peekPro: loadPro,
		prefetchBcs: async (ref) => loadBcs(ref),
		peekBcs: loadBcs,
		prefetchVvc: async (ref) => loadVvc(ref),
		peekVvc: loadVvc,
		prefetchVvcEffect: async (ref) => loadVvcEffect(ref),
		prefetchBamFactory: async (ref) => loadBamFactory(ref),
		peekBamFactory: loadBamFactory,
		setBamFactoryResolver: (resolver) => {
			bamFactoryResolver = resolver;
		},
		peekScrollbarTemplate: () =>
			memo(
				parsed,
				"SBGLOB",
				"scrollbar template",
				() => createScrollbarTemplate(loadBamFactory, { gameType }),
				true,
			),
		peekBamFont: loadBamFont,
		peekMosSprite: loadMosSprite,
		peekPlt: (ref) =>
			memo(
				parsed,
				`plt:${upper(ref)}`,
				"PLT",
				() => {
					const bytes = scheduler.getBytesSync(ref, extToType("plt"));
					return bytes ? parsePlt({ name: ref, bytes }) : null;
				},
				true,
			),
		peekWed: loadWed,
		// GetResourceHolder<ImageMgr> (ResourceManager.cpp:185–226): try the
		// image formats and return a fresh importer for the first successful read.
		peekImageMgr: (ref) => {
			const key = upper(ref);
			if (isNone(key)) return null;
			for (const [extension, Importer] of [
				["bmp", BMPImporter],
				["png", PngImporter],
			]) {
				const bytes = scheduler.getBytesSync(key, extToType(extension));
				if (!bytes) continue;
				const importer = new Importer({ compression });
				if (importer.import({ name: key, bytes })) return importer;
			}
			return null;
		},
		peekTis: loadTis,
		existsTis,
		prefetchDlg: async (ref) => loadDlg(ref),
		peekDlg: loadDlg,
		prefetchParsed: async (ref, ext) =>
			({ itm: loadItem, spl: loadSpell, sto: loadStore, eff: loadEffect, cre: loadCreature })[
				ext
			]?.(ref) ?? null,
		prefetchTables: async (refs) => refs.map(loadTable),
		prefetchIdsMany: async (refs) => refs.map(loadIds),
		prefetchPros: async (refs) => refs.map(loadPro),
	};
}

/**
 * Port addition (memory law, decisions.md r1622/r1739/r1750): the memo maps that live
 * outside `createResourceCache` get the same bound as its own `remember` — oldest key out
 * past the cap, and the value is simply recomputed on the next miss (every loader here is
 * pure over the resource bytes, so an eviction costs one read, never correctness).
 */
export function rememberBounded(map, key, value, limit) {
	map.set(key, value);
	if (map.size <= limit) return value;
	const oldest = map.keys().next().value;
	map.delete(oldest);
	return value;
}

/**
 * The injected GameData services, reading synchronously from the cache. loadItem builds
 * an engine Item (importItem) and loadCreature an engine Actor (importCreature); spell /
 * store / effect loaders currently return the parsed resource objects (engine-class
 * importers are the next wiring step).
 */
export function createGameDataServices(cache, opts = {}) {
	// One Table wrapper per 2DA, bounded like the parsed tables behind it (256, the cap
	// `memo` in createResourceCache applies to `tables`): a dropped wrapper only costs one
	// `peekTable` re-read, while an unbounded map kept every parsed table alive forever
	// (wave-14 S2-03).
	const wrapped = new Map();
	const WRAPPED_TABLE_LIMIT = 256;
	const warnedTables = new Set();
	const logger = opts.logger ?? mainLogger;
	const services = {
		// Engine subsystems expect the engine Table wrapper (getRowCount/queryFieldUnsigned/
		// findTableValue…), not the raw core Table2da — e.g. Game's SlotTable slot config.
		// GameData's Log(level, owner, message) calls (ResolveRandomItem, SPLImporter, …)
		log: (level, owner, message) =>
			logTo(logger, parseLogLevel(level, LOG_LEVEL.MESSAGE), owner, message),
		// GameData.cpp:321–328: BAM decode needs the resource scheduler (PVRZ pages)
		// and the zlib codec (RLE/C1 deflate), exactly as upstream's ResourceManager.
		scheduler: cache.scheduler,
		compression: cache.compression,
		getMilliseconds: opts.getMilliseconds,
		logger,
		// SOAK-17 (r2288): the item loader read `services.loadSymbol`, but the bag never
		// carried it, so IWD's zzweaps race rows silently resolved to nothing.
		loadSymbol: opts.loadSymbol ?? null,
		// GameData is a ResourceManager upstream: Exists / GetResourceStream (VEF objects …)
		exists: (ref, type) =>
			cache.scheduler?.hasSync?.(ref, type) ?? Boolean(cache.scheduler?.getBytesSync?.(ref, type)),
		getResourceStream: (ref, type) => {
			const bytes = cache.scheduler?.getBytesSync?.(ref, type);
			return bytes ? new MemoryStream(upper(ref), bytes) : null;
		},
		getGame: () => opts.actorServices?.game ?? null,
		// GameData::GetPalette / GetAnySprite read images through this (GameData.cpp:138, 305)
		getImageMgr: (ref) => cache.peekImageMgr?.(ref) ?? null,
		// GameData::GetFactoryResource (GameData.cpp:310–360) for BAMs: GetBAMSprite,
		// GetAnySprite and the GUIScripts' Button_SetSprites / item icons
		getFactoryResource: (ref, type) =>
			type === SClassID.IE_BAM_CLASS_ID ? (cache.peekBamFactory?.(ref) ?? null) : null,
		campaignTable: (ref) =>
			cache.campaignTables instanceof Map ? cache.campaignTables.get(upper(ref)) : undefined, // CAMPAIGN-1
		loadTable: (ref, silent = false) => {
			const key = services.campaignTable(ref) ?? upper(ref);
			if (wrapped.has(key)) return wrapped.get(key);
			// unhardcoded/<game> and unhardcoded/shared are the last search-path sources
			// (Interface.cpp:395–401), so a table missing from the install resolves there.
			const t = cache.peekTable(key);
			const w = t ? new Table(t, key) : null;
			if (!w && !silent && key && !warnedTables.has(key)) {
				warnedTables.add(key);
				// name the caller so a log line like "CHMB1.2da" can be traced without a debugger
				const caller = (new Error().stack ?? "")
					.split("\n")
					.slice(2, 6)
					.map((l) =>
						l
							.trim()
							.replace(/^at /, "")
							.replace(/\(?file:\/\/.*\/src\//, "("),
					)
					.join(" <- ");
				logger.warning("2DA", "missing stats table {}.2da (requested by {})", key, caller);
			}
			return rememberBounded(wrapped, key, w, WRAPPED_TABLE_LIMIT);
		},
		loadSpell: (ref) => importSpell(cache.peekSpell(ref), opts.actorServices?.gameData ?? null),
		// SaveStore wrote the STO into CachePath; the next GetStore reads that file
		forgetStore: (ref) => cache.forgetParsed(ref, "sto"), // same closure object; a `?.` here would only hide a rename
		// StoreMgr::GetStore(new Store()) (STOImporter): a Store built from the parsed STO
		loadStore: (ref) => {
			const rec = cache.peekStore(ref);
			if (!rec) return null;
			return storeFromRecord(
				rec,
				String(ref).toUpperCase(),
				readItemServices(opts.actorServices ?? {}),
				{
					saveAsOriginal: opts.config?.SaveAsOriginal,
					// STOImporter.cpp:125–134 — conditional stock (PST `InfiniteSupply > 0`):
					// the strref holds trigger text, DialogMgr::GetCondition compiles it and
					// the runtime evaluates it against the shopper (Store.cpp:44–56). Without
					// these three the STO's gated rows were "treated as available" forever
					// (found-issues TRADE-STORES-1): the shop's Store comes from here, not from
					// openStoreSession's own `?? storeFromRecord(...)` arm. `bootEngine` supplies
					// the thunk because this factory has no script runtime of its own.
					...(typeof opts.storeTriggerServices === "function" ? opts.storeTriggerServices() : {}),
				},
			);
		},
		// GameData::GetEffect (GameData.cpp:211–235) gets an Effect from the EFF importer.
		loadEffect: (ref) => {
			const record = cache.peekEffect(ref);
			return record ? importEffect(record, { hasFeature: opts.hasFeature }) : null;
		},
		loadCreature: (ref, partySlot = 0) => {
			const parsed = cache.peekCreature(ref);
			return parsed
				? importCreature(parsed, opts.actorServices ?? {}, { inParty: partySlot })
				: null;
		},
		getScriptedAnimation: (effect, doublehint) =>
			opts.actorServices?.getScriptedAnimation?.(effect, doublehint) ?? null,
		// The core-> seams GameData::GetScriptedAnimation hands a VVC
		// (GameData.cpp:239–257 → ScriptedAnimation.cpp:310,365–382,515–538).
		// r1648 W10-FXA-1: `audio`, `getPalette16` and `getDictionary` were never
		// defined, so `ScriptedAnimation.updateSound`'s `if (!this.audio) return`
		// silently dropped every VVC sound and `setPalette` copied an empty palette.
		// core->GetPalette16(idx) is the Palette16; ScriptedAnimation::SetPalette copies
		// its 12 colour entries (ScriptedAnimation.cpp:365–382), so the seam hands the
		// colour array (CharAnimations.js:986 reads the same `.colors`).
		getPalette16: opts.getPalette16 ?? ((idx) => getPalette16(idx)?.colors ?? []),
		getDictionary: opts.getDictionary ?? (() => getDictionary()),
		audio: opts.audio ?? {
			// lazy accessors: AudioPlayback/AudioSettings live on Interface and are
			// created at the end of its ctor (Interface.cpp:1148–1151), long after
			// gamedata (Interface.cpp:302)
			get settings() {
				return getAudioSettings();
			},
			get playback() {
				return getAudioPlayback();
			},
			get spatialMonitor() {
				return getAudioSpatialMonitor();
			},
		},
		hasFeature: opts.hasFeature ?? interfaceHasFeature,
		getDictionaryValue: opts.getDictionaryValue ?? ((_name, def) => def),
		getReputation: opts.getReputation ?? (() => 0),
		getMaximumAbility: opts.getMaximumAbility ?? (() => 25),
		useAsLibrary: opts.useAsLibrary ?? false,
	};
	const itemMgr = new ItemMgr({ loadTable: services.loadTable }); // ItemMgr.cpp:14–19
	// The opcode registry is built after GameData (boot's later wiring step), so the ZZ
	// weapon path resolves its EffectRefs through a late-bound accessor — the same lazy
	// idiom the `audio` seam above uses (r1690 W10-PLG-13b).
	let effectRefResolver = null;
	services.setEffectRefResolver = (fn) => {
		effectRefResolver = fn;
	};
	// EffectQueue::ResolveEffect for the item dict (GUIScript.cpp:9200): without it no scroll was
	// a scroll to learn from, so the item page had no "Write Magic" (SCROLL-LEARN-1).
	services.resolveEffect = (effectRef) => effectRefResolver?.(effectRef) ?? -1;
	services.loadItem = (ref, silent) =>
		importItem(cache.peekItem(ref, silent), {
			name: ref,
			itemMgr,
			loadTable: services.loadTable,
			loadSymbol: services.loadSymbol,
			resolveEffect: services.resolveEffect,
			isPST: opts.isPST ?? false,
			hasFeature: opts.hasFeature ?? interfaceHasFeature,
		}); // GameData.cpp:166–168, GetItem(resname, silent)
	return services;
}

export function createCharAnimationsFactory(avatarRows, services = {}) {
	const table = avatarRows.map((row) => {
		const s = new AvatarStruct();
		s.AnimID = row.animId;
		s.Prefixes = [...row.prefixes];
		s.AnimationType = row.animType;
		s.CircleSize = row.circleSize;
		s.PaletteType = row.paletteType;
		s.Size = row.size;
		s.BloodColor = row.bloodColor;
		s.StanceOverride = Array.from(row.stanceOverride);
		s.WalkSound = row.walkSound;
		s.WalkSoundCount = row.walkSoundCount;
		s.ShadowAnimation = row.shadowAnimation; // shadows.2da (:181-197, r1601)
		// CharAnimations.cpp:162–163 bloodclr ASSIGNS Flags, :223 wingbuff ORs in —
		// the port keeps the two merge results separate, so combine them here (w9 A1).
		s.Flags = (row.bloodFlags | row.flags) >>> 0;
		s.WalkScale = row.walkScale ?? 0; // resdata.ini (:96–108, w9 A2)
		s.RunScale = row.runScale ?? 0;
		s.Bestiary = row.bestiary ?? -1;
		return s;
	});
	const factory = (animID, armorType = 0) => {
		const anims = new CharAnimations(services);
		anims.AvatarTable = table;
		const id = animID & 0xffff;
		// The floor lookup is `findAvatarRow` (CharAnimations.cpp:713–739), which also
		// owns the PST ONE_BYTE_ANIMID collapse (:726–731, w9 A3) — one home for the law.
		const row = findAvatarRow(avatarRows, id, {
			oneByteAnimId: services.hasFeature?.(GFFlags.ONE_BYTE_ANIMID),
		});
		const n = row ? avatarRows.indexOf(row) : -1;
		if (n >= 0) {
			anims.AvatarsRowNum = n;
			anims.setArmourLevel(armorType);
			anims.setSpace(services.getAnimationFile?.(id)?.look);
			return anims;
		}
		// CharAnimations.cpp:739 — floor-lookup miss ({:#x} pre-rendered); SetAnimationID
		// then logs "Missing animation for" (:407, r1398) on the empty ResRefBase
		Log(
			LogLevel.ERROR,
			"CharAnimations",
			"Invalid or nonexistent avatar entry: 0x{}",
			id.toString(16),
		);
		return anims; // no row: ResRefBase stays "" and SetAnimationID bails (GemRB parity)
	};
	// CharAnimations::GetAvatarsCount / GetAvatarStruct (CharAnimations.cpp:236–244) are
	// static over the one AvatarTableLoader table: the same rows every CharAnimations shares
	factory.getAvatarsCount = () => table.length;
	factory.getAvatarStruct = (rowNum) => table[rowNum] ?? null;
	return factory;
}

/**
 * Assemble a bootable engine from injected platform services. Returns the resource
 * pipeline, cache, GameData and Game plus the platform proxies. `config` is the
 * GameConfig (dataPath/overridePath/cdPaths). Audio may be a no-op proxy; movies skipped.
 *
 * @param {{ filesystem: object, compression?: object, config?: object,
 *   video?: object, audio?: object, input?: object, time?: object, ui?: object,
 *   hasFeature?: (flag:number)=>boolean, logger?: object }} deps
 */
/**
 * The vendored `unhardcoded/<gameType>/gemrb.ini` sets boot may read. Upstream never picks a
 * table by name: `LoadGemRBINI` asks for the `gemrb` resref (`Interface.cpp:1500`) and the
 * resource manager answers with the mounted `unhardcoded/<GameType>` set (`:388–402`), so the
 * setup is always the running game's own. The port mounts the same sets as data, and this map
 * is the resref lookup over them.
 */
/**
 * IWE-8, WALKRATE-1 (port deviation, rule 25): Actor.cpp:401–431 notes EE per-animation INIs, but upstream takes
 * the rates of the older games, or the number of pictures in a walk. general.move_scale is a movement
 * rate, not the inverse PST walkscale. Only replace the inherited stock table, never a mod's table.
 */
export function createAnimationRateLookup(gameType, scheduler) {
	const stock = {
		iwdee: UNHARDCODED_IWDEE,
		bg2ee: UNHARDCODED_BG2EE,
		bgee: UNHARDCODED_BGEE,
	}[gameType];
	if (!stock) return null;
	const table = scheduler.getTextSync("MOVERATE", extToType("2da"));
	if (table !== stock["moverate.2da"]) return null;
	const rates = new Map();
	return (id) => {
		if (!Number.isInteger(id) || id < 0 || id > 0xffff) return null;
		if (rates.has(id)) return rates.get(id);
		const ref = id.toString(16).padStart(4, "0").toUpperCase();
		const text = scheduler.getTextSync(ref, extToType("ini"));
		const raw = text ? parseIni(text).getKeyAsString("general", "move_scale", "").trim() : "";
		const rate = /^\d+$/.test(raw) && Number(raw) <= 255 ? Number(raw) : null;
		if (raw && rate === null)
			Log(LogLevel.WARNING, "Boot", "Invalid move_scale {} in {}.ini", raw, ref);
		return rememberBounded(rates, id, rate, 256);
	};
}

/**
 * Port addition (r2303, IWE-2; decisions.md): per game type, the GUI BAMs shipped at an
 * integer multiple of their CHU size, which the resource cache scales down once
 * (`AnimationFactory.scaleFramesDown`).
 */
const GUI_ART_SCALE_BY_TYPE = Object.freeze({
	iwdee: IWDEE_GUI_ART_SCALE,
	pstee: PSTEE_GUI_ART_SCALE,
});

const GEMRB_INI_BY_TYPE = Object.freeze({
	// BG1PROF-1: upstream reads the `gemrb` resref through the mounted `unhardcoded/<GameType>`
	// source (Interface.cpp:1500 + :395), so bg1's own gemrb.ini is what a bg1 game gets —
	// RandomBanterDialogs = 1 (bg1/gemrb.ini:143) against bg2's 0 (:144).
	bg1: UNHARDCODED_BG1,
	bg2: UNHARDCODED_BG2,
	// IWD-PROF-1: classic IWD's gemrb.ini is not bg2's — 49 of 112 keys differ, among them
	// INIConfig (icewind.ini vs baldur.ini, iwd/gemrb.ini:53), StepTime 637 vs 566 (:61),
	// MaxFXOpcode 265 vs 317 (:64) and HasEXPTABLE 1 vs 0 (:105).
	iwd: UNHARDCODED_IWD,
	// UNHARDCODED-HOW-1 (wave 22): HoW's ini is neither bg2's nor iwd's — 49 of its 111 keys
	// differ from bg2's and 5 from iwd's (how/gemrb.ini:43 MovieFont NORMAL vs REALMS2, :64
	// MaxFXOpcode 296 vs 265, :70 WindowTitle "Icewind Dale: Heart of Winter", :116
	// HasSpecificDamageBonus 1 vs 0, :148 SelectiveMagicRes 1 vs 0).
	how: UNHARDCODED_HOW,
	bg2ee: UNHARDCODED_BG2EE,
	iwd2: UNHARDCODED_IWD2,
	bgee: UNHARDCODED_BGEE,
	iwdee: UNHARDCODED_IWDEE,
	pst: UNHARDCODED_PST,
	pstee: UNHARDCODED_PSTEE,
});

/**
 * LoadGemRBINI (Interface.cpp:1498–1609) feature half: for a GameType, parse the vendored
 * `unhardcoded/<gameType>/gemrb.ini` for feature and cursor resource names.
 */
/**
 * Interface::GameNameResRef (Interface.cpp:485–489) — INIConfig with its extension chopped
 * (`torment.ini` → `torment`, `icewind2.ini` → `icewind2`), which is the base name of every
 * GAM/SAV/BMP the save layer reads and writes (Interface.cpp:2546, :3832) and what
 * SaveGameIterator names its slots after (SaveGameIterator.cpp:233–238,339,446). A host may
 * override the base with `config.gameName`; a game without an INIConfig falls back to baldur.ini.
 * @param {string} iniConfig Interface::INIConfig
 * @param {string} [override] config.gameName
 */
export function saveBaseName(iniConfig, override) {
	if (override) return String(override);
	const name = String(iniConfig || "baldur.ini");
	const dot = name.indexOf(".");
	// ResRefs are upper case everywhere else in the port (the VFS folds case), and the
	// previous default was "BALDUR"; keep that convention so file names stay stable.
	return (dot > 0 ? name.slice(0, dot) : name).toUpperCase();
}

export function loadGemRBINI(gameType, logger = mainLogger, scheduler = null) {
	// Interface.cpp:1500 — `gamedata->GetResourceStream("gemrb", IE_INI_CLASS_ID)` walks the
	// whole search path, so a gemrb.ini in the game's override/ (the mod mechanism) beats the
	// mounted unhardcoded/<GameType> copy (UE-UA-3). Since r1693 the mount is the game's own
	// set, so the search path answers with the right file for every vendored type.
	const iniType = extToType("ini");
	// getTextSync answers "" for a miss, so ask whether the resource exists first
	const mounted = scheduler?.hasSync?.("GEMRB", iniType)
		? scheduler.getTextSync("GEMRB", iniType)
		: null;
	if (typeof mounted === "string") {
		logger.message("Core", "Loading game type-specific GemRB setup '{}'", "gemrb.ini");
		return parseIni(mounted);
	}
	if (scheduler) {
		Log(
			LogLevel.WARNING,
			"Core",
			"gemrb.ini is not on the search path for game type {}; reading the vendored set",
			gameType,
		);
	}
	const set = GEMRB_INI_BY_TYPE[gameType];
	if (!set) {
		// A type with no vendored set (every upstream directory is keyed since wave 22; a mod or a
		// future game id is not) keeps BG2's engine setup — what the bg2 fallback gave it before —
		// and a missing setup must be visible, not silent (rule 12).
		logTo(
			logger,
			LOG_LEVEL.WARNING,
			"Core",
			`No vendored unhardcoded/${gameType}/gemrb.ini; using unhardcoded/bg2's setup`,
		);
	}
	const text = (set ?? UNHARDCODED_BG2)["gemrb.ini"];
	if (typeof text !== "string") {
		// upstream ThrowException("could not open gemrb.ini")
		throw new Error(`could not open gemrb.ini for game type ${gameType}`);
	}
	logger.message(
		"Core",
		"Loading game type-specific GemRB setup '{}'",
		`unhardcoded/${gameType}/gemrb.ini`,
	);
	return parseIni(text);
}

/**
 * Port addition (owner directive 2026-12-23): the message window's text and name fonts at the
 * original Enhanced Editions' sizes (MessageWindow.js styleMessageArea). They live here because
 * fonts.2da is GemRB's own file, vendored byte for byte. The faces' own line height (19 at 20 px) is
 * less than their letters need: capitals ran into the line above.
 */
export const MESSAGE_LOG_FONTS = Object.freeze([
	{ resref: "LOGTEXT", fontName: "NORMAL", pxSize: 20, lineHeight: 22 },
	{ resref: "LOGNAME", fontName: "STONESML", pxSize: 16, lineHeight: 22 },
]);

/**
 * Port deviation (owner directive, 2026-12-12; TITLEFONT-1): the size a TrueType face is opened at when
 * fonts.2da's own is wrong for the pages. GemRB asks for 14 px in every row (bg2ee/fonts.2da), but
 * the EE CHU pages are laid out around the REALMS bitmap font, whose letters are exactly twice as
 * wide as the face's at 14 px (H 20 to 10, A 18 to 9, x 20 to 10), so every page title drew at half
 * its size. The other faces match their bitmaps to within two pixels.
 */
export const EE_FACE_SIZES = Object.freeze({ REALMS: 28 });

const CAPITAL_H = "H".charCodeAt(0);

/** Resource-only font bootstrap shared by the Interface and isolated GUI previews. */
export async function loadGameFonts({
	loadTable,
	loadBam,
	getTtfBytes,
	video,
	zeroSpace = false,
	logger = mainLogger,
	extraFonts = [],
	faceSizes = {},
	outlines = false,
	western = false,
}) {
	// Port addition (owner request, 2026-12-28; OUTLINELETTERS-1): a game with nothing but picture fonts
	// gets smooth letters in the same places, where the host has a font like it.
	const withOutlines = (font, fontName) => {
		const outline = outlines && font ? video?.loadOutlineFont?.(fontName) : null;
		if (outline) {
			const count = addOutlineLetters(font, outline, { western });
			logger.debug("FONT", "{}: {} letters with an outline", fontName, count);
		}
		return font;
	};
	// ResourceManager.cpp:194–213 tries the preferred type first, then the other
	// registered font type. Hosts without a face raster driver use BAM fallback.
	async function resolveTtf(fontName, pxSize) {
		if (!video?.loadFontFace) return null;
		const bytes = getTtfBytes(fontName);
		if (!bytes) return null;
		try {
			const font = await loadTtfFont(
				bytes,
				pxSize,
				(data, size) => video.loadFontFace(data, size),
				zeroSpace,
			);
			// Port deviation (owner directive, 2026-12-12; FONTTOP-1): the EE faces state an ascent lower
			// than their capitals (NORMAL and STONESML at 14 px: 10, with letters of 11), so the letters
			// left their line and a box one line high cut them. The baseline drops by that much, which is
			// also where the bitmap NORMAL has it (11), and the line grows by it, or the tails of the last
			// line are cut instead. Asked of the face: the font would keep the H.
			if (font) {
				const capital = font.face.getGlyph?.(CAPITAL_H)?.top ?? 0;
				const rise = Math.max(0, capital - font.Baseline);
				font.Baseline += rise;
				font.LineHeight += rise;
			}
			return font;
		} catch (err) {
			logger.warning("FONT", "Could not load font {}: {}", fontName, err.message);
			return null;
		}
	}
	await loadFonts({
		loadTable,
		resolveFont: async (fontName, { background, preferredType, pxSize: tableSize }) => {
			const bam = () => withOutlines(loadBam(fontName, background), fontName);
			const pxSize = faceSizes[fontName.toUpperCase()] ?? tableSize;
			if (preferredType === SClassID.IE_BAM_CLASS_ID) return bam() ?? resolveTtf(fontName, pxSize);
			return (await resolveTtf(fontName, pxSize)) ?? bam();
		},
	});
	// Only a TrueType face can be drawn at another size; without one the log keeps upstream's font.
	for (const { resref, fontName, pxSize, lineHeight } of extraFonts) {
		const font = await resolveTtf(fontName, pxSize);
		if (font) {
			font.LineHeight = lineHeight;
			addLoadedFont(resref, font);
		} else
			logger.debug("FONT", "No TrueType {} for {}; the log keeps its CHU font", fontName, resref);
	}
}

/**
 * Speech duration from the sound header (no full decode) — GSUtils.cpp:526–559
 * sets the speaker's wait to the audio length so voiced lines pause for the voice,
 * not a full round. Returns milliseconds (0 when undeterminable).
 * SoundMgr.h:29–35 GetLengthMs: trunc at each integer step, and ACM samples are the
 * interleaved total, so divide by channels as well (audit A1/A3, r1624).
 * Exported for the headless trunc-law pin.
 *
 * Reader dispatch (r1630): ResourceManager::GetResource tries every SoundMgr
 * reader for the resource class until one accepts the stream
 * (ResourceManager.cpp:207–220), and each reader sniffs its own signature —
 * ACMReader `WAVC`/IP_ACM (ACMReader.cpp:18–28), OGGReader `OggS`
 * (OGGReader.cpp:63–67), WAVReader `RIFF` (WAVReader.cpp:120). The order here
 * mirrors that: ACM first, then Ogg, then RIFF PCM. Ogg matters on the default
 * BG2:EE target, whose whole sound library is Ogg bytes inside .wav/.acm
 * resources (OGGReader.cpp:161–166 — “ees suck, eg. GAM_04.wav is actually an
 * ogg file”); without it every EE voice wait was 0.
 */
export function soundDurationMs(bytes) {
	try {
		const sig4 = String.fromCharCode(bytes[0], bytes[1], bytes[2], bytes[3]);
		// OGGReader (OGGReader.cpp:61–110): channels/rate from the identification
		// header, frames from the last page's granule position (ov_pcm_total).
		if (isOggSound(bytes)) return oggSoundInfo({ name: "sfx", bytes }).lengthMs;
		if (!isAcmSound(bytes) && sig4 !== "RIFF") return 0; // no reader claims it
		const r = new MemoryStream("sfx", bytes);
		if (sig4 === "WAVC") r.seek(28, GEM_STREAM_START);
		else r.seek(0, GEM_STREAM_START);
		const marker = r.readDword();
		if (marker === 0x01032897) {
			// ACM: sampleCount / channels / sampleRate
			const sampleCount = r.readDword();
			const channels = r.readWord();
			const sampleRate = r.readWord();
			return sampleRate && channels
				? Math.trunc((Math.trunc(sampleCount / channels) * 1000) / sampleRate)
				: 0;
		}
		// WAV (RIFF): walk the chunks via parseWavHeader (WAVReader.cpp:131–169) —
		// r1626 SD-3: no fixed offsets. samples = dataLength (>>1 iff 16-bit)
		// (WAVReader.cpp:171–173); the GetLengthMs law divides by channels exactly
		// once and guards channels==0 || rate==0 → 0 (SoundMgr.h:31–35) — r1626
		// SD-1/SD-2: the old code divided by channels twice on the 8-bit path and
		// could return Infinity (bits=0 short fmt) into setWait.
		if (sig4 === "RIFF") {
			const h = parseWavHeader(bytes);
			const { channels, sampleRate } = h;
			return sampleRate && channels
				? Math.trunc((Math.trunc(h.samples / channels) * 1000) / sampleRate)
				: 0;
		}
	} catch (err) {
		// undeterminable: the line plays without a voice-length wait
		logTo(
			mainLogger,
			LOG_LEVEL.WARNING,
			"Sound",
			`sound length undeterminable: ${err?.message ?? err}`,
		);
	}
	return 0;
}

/**
 * ResourceManager::GetResourceHolder<SoundMgr> (ResourceManager.cpp:207–220): every SoundMgr
 * reader registered for the resource class gets the stream until one accepts it. Each
 * sniffs its own signature: ACMReader `WAVC`/IP_ACM (ACMReader.cpp:18–28), OGGReader `OggS`
 * (OGGReader.cpp:63–67, registered for wav and acm too: "ees suck"), WAVReader `RIFF`
 * (WAVReader.cpp:120). Returns a SoundMgr (getNumSamples/getChannels/getSampleRate/
 * readSamples/getLengthMs), or null when no reader takes it (logged, rule 12).
 * @param {Uint8Array} bytes
 * @param {string} name resource name, for the log
 */
export function createSoundMgr(bytes, name = "sound") {
	try {
		if (isAcmSound(bytes)) return soundMgrOf(new AcmReader({ name, bytes }));
		if (isOggSound(bytes)) return soundMgrOf(new OggReader({ name, bytes }));
		const sig4 = String.fromCharCode(bytes[0], bytes[1], bytes[2], bytes[3]);
		if (sig4 === "RIFF") return soundMgrOf(new WavPcmReader(bytes, name));
		logTo(
			mainLogger,
			LOG_LEVEL.WARNING,
			"ResourceManager",
			`${name}: no SoundMgr reader accepts it`,
		);
	} catch (err) {
		logTo(
			mainLogger,
			LOG_LEVEL.WARNING,
			"ResourceManager",
			`${name}: SoundMgr import failed: ${err?.message ?? err}`,
		);
	}
	return null;
}

/** The SoundMgr accessors (SoundMgr.h:27–47) over a reader's fields. */
function soundMgrOf(reader) {
	return {
		reader,
		getNumSamples: () => reader.samples,
		getChannels: () => reader.channels,
		getSampleRate: () => reader.sampleRate,
		readSamples: (buf, n) => reader.readSamples(buf, n),
		readSamplesIntoChannels: (a, b, n) => reader.readSamplesIntoChannels(a, b, n),
		// SoundMgr::GetLengthMs (SoundMgr.h:29–35)
		getLengthMs: () =>
			reader.channels === 0 || reader.sampleRate === 0
				? 0
				: Math.floor((Math.floor(reader.samples / reader.channels) * 1000) / reader.sampleRate),
	};
}

/** The GemRB.log writer of the running boot (replaced on the next boot). */
let gemrbLogWriter = null;

/**
 * Port addition (rule 21): the retry buffer is bounded. stdio's FILE* holds one fixed BUFSIZ
 * and a failed fflush loses the chunk; the port keeps the chunk so a transient refusal is not
 * lost silently (wave-14 S2-01) — but a host that refuses every append must not accumulate the
 * whole session in memory. 1 MiB holds ~128 maximum-size lines (`formatMessage` caps one
 * message at 8192 bytes); past it the oldest chunks go and the first loss is named once.
 */
const LOG_PENDING_CAP = 1024 * 1024;

/**
 * `fopen(path, "wb")` for the GemRB.log writer (Logging.cpp:101–117). The host filesystem's
 * sync write is the platform seam (VFS writeFileSync/appendFileSync → the injected adapter);
 * creating the file with zero bytes is the "wb" truncation that decides whether the open
 * succeeded, so a refused path (read-only mount, missing directory) returns null and
 * addGemRBLog tries CachePath. Chunks wait in `pending` until `flush` writes them at the file
 * position, exactly like a stdio FILE* (wave-14 S2-01).
 */
/**
 * GameCheck.HasMod's weidu.log read (GameCheck.py:92–116). Upstream is Python's blocking
 * `open()`; the JS shape of a blocking read is the platform filesystem's synchronous
 * contract — `openSync`/`readSync`, the one ResourceManager itself uses — and weidu.log is
 * latin-1 text, the decoder the module's doc names. A missing file (or a filesystem without
 * the sync pair) answers null, which is the caller's own "not present" path, and says so at
 * DEBUG (rule 12) instead of throwing into a GUI script.
 * @param {{openSync?: (path: string) => {size: number, readSync: (o: number, n: number) => Uint8Array}|null}} filesystem
 * @returns {(path: string) => string|null}
 */
export function createLooseTextReader(filesystem) {
	return (path) => {
		try {
			const file = filesystem?.openSync?.(path);
			if (!file) return null;
			return new TextDecoder("latin1").decode(file.readSync(0, file.size));
		} catch (error) {
			Log(LogLevel.DEBUG, "GUIScript", "readTextFile: {} ({})", path, error?.message ?? error);
			return null;
		}
	};
}

export function openLogFileSink(path) {
	// fopen "wb" decides whether the open succeeded (Logging.cpp:100–107). The adapter's
	// `false` is a refused fopen, so a read-only host never yields a sink that appends nowhere.
	if (!writeFileSync(path, new Uint8Array(0))) return null;
	// The stdio `FILE*` of createStreamLogWriter: chunks queue in the C buffer and each
	// fflush writes only them, at the file position (Logger.cpp:48–60). Keeping the pending
	// bytes (never the session) is what makes a boot's logging O(n) instead of O(n²)
	// (wave-14 S2-01).
	const encoder = new TextEncoder();
	let pending = [];
	let pendingBytes = 0;
	let reportedDrop = false;
	const sink = (chunk) => {
		const bytes = encoder.encode(chunk);
		pending.push(bytes);
		pendingBytes += bytes.length;
	};
	sink.flush = () => {
		if (!pendingBytes) return;
		let write = new Uint8Array(pendingBytes);
		let offset = 0;
		for (const part of pending) {
			write.set(part, offset);
			offset += part.length;
		}
		// A refused append keeps the bytes pending for the retry, bounded by LOG_PENDING_CAP
		// (rule 21). Reported through the host logger, never through Log(): a line logged from
		// inside a flush would re-enter this same sink.
		if (!appendFileSync(path, write)) {
			let dropped = 0;
			while (pendingBytes > LOG_PENDING_CAP && pending.length > 1) {
				const oldest = pending.shift();
				pendingBytes -= oldest.length;
				dropped += oldest.length;
			}
			// One report per sink: a sustained refusal would otherwise log a drop line per
			// message, which is the noise this fix exists to remove.
			if (dropped && !reportedDrop) {
				reportedDrop = true;
				mainLogger.warning(
					"Logging",
					"{}: dropped {} bytes of buffered log text past the {} byte retry cap (reported once)",
					path,
					dropped,
					LOG_PENDING_CAP,
				);
			}
			return;
		}
		pending = [];
		pendingBytes = 0;
		write = null;
	};
	return sink;
}

export async function bootEngine({
	filesystem,
	compression,
	config = {},
	video,
	makeMoviePlayer,
	openAreaFilm,
	audio,
	input,
	time,
	ui,
	hasFeature,
	logger = mainLogger,
	getMilliseconds = () => Date.now(),
	// VFS UserProfilePath (VFS.cpp:549–586): the host filesystem supplies it (node: HOME /
	// XDG / App Store container; web: none). AddGameOverrides(true) mounts from here
	// (Interface.cpp:216–253), so a host that can name the EE profile folder gets the user's
	// own portraits/characters/sounds/override.
	userProfilePath = filesystem?.userProfilePath?.() ?? "",
	writeCharacterFile = null,
	runCharacterExport = (write) => write(),
}) {
	// GemRB's global Log() (Logging.js — Scriptable/FXOpcodes/GameScript call sites)
	// reaches the same filtered console as the injected logger.
	routeGemRBLog(logger);
	// `delete core` before `new Interface` (Interface.cpp:676–699): every Interface member of a
	// previous in-process boot is released first, so its Game/area graph is collectable while
	// this one builds instead of after (r1708, found-issues row 114).
	// It runs first, before this boot installs its config and plugins.
	destroyInterface();
	// …and the previous boot's resource cache with it (its closures reach that boot's Game).
	activeResourceCache?.dispose?.();
	activeResourceCache = null;
	// PluginLoader: the PNG importer registers itself for IE_PNG_CLASS_ID
	// (PNGImporter.cpp:201–205 PLUGIN_IE_RESOURCE). Without it IsAvailable(IE_PNG_CLASS_ID)
	// is false, so the character-portrait directory never offers `.png` files
	// (Interface.cpp:2281–2286) and nothing can decode a PNG asset.
	registerPngPlugin({ compression });
	// Canonical core->config store (Interface.h:333; Interface.js getConfig).
	setConfig(config);
	// Canonical Interface::vars/tokens stores (Interface.h; GetDictionary (Interface.cpp:2015–2018),
	// GetTokenDictionary (Interface.cpp:2021–2024)). Upstream owns one Interface per process; the
	// reset is the harness seam for a fresh engine in the same realm.
	resetDictionaries();
	// ScriptEngine::GUIDict is a process static (ScriptEngine.cpp:9) emptied when the old
	// Interface's views die (~View → ClearScriptingRefs, View.cpp:920–932). A fresh engine in
	// the same realm starts from an empty registry; otherwise the previous boot's GameControl/
	// windows keep their ids (the new boot's RegisterScriptingRef is refused) and retain the
	// whole previous Game graph (memory leak across in-process boots, r1623).
	ScriptEngine.GUIDict.clear();
	// Interface::Init casts QuitFlag = QF_CHANGESCRIPT (:568) and arms the first GUI script,
	// `SetNextScript("Start")` (:408, "Start is the first script executed"). Main's first
	// HandleFlags pass is therefore `LoadScript("Start")` + `RunFunction("Start", "OnLoad")`:
	// a fresh boot always lands in the game's own start flow — logo movie, campaign chooser,
	// main menu — and never in a host-chosen campaign, area or party. A host dev entry
	// replaces it with `armDevStart` (SetNextScript("DevStart"), mechanics/runtime/boot-order.md §3).
	// Library use never arms it (`if (!config.UseAsLibrary)`, :404–408): only the flag is cast.
	setQuitFlag(QuitFlags.CHANGESCRIPT);
	if (!config.UseAsLibrary) interfaceSetNextScript("Start");
	// Each new Interface starts with empty gamectrl and worldmap members
	// (Interface.h:294,307).
	setGameControl(null);
	setWorldMap(null);
	// Install Interface::WorldMapName before the first UpdateMasterScript lookup.
	const worldMapRef = config.worldMap ?? "worldmap";
	setWorldMapNames(worldMapRef); // Interface.h:373
	// Interface::Interface hands VFS its config (Interface.cpp:281; VFS.cpp reads
	// core->config.CaseSensitive / AbsoluteGemRBPath). setVFSConfig had no caller, so a
	// GemRB.cfg CaseSensitive never reached ResolveCase (wave-16 W16-S1-03). A partial host
	// config keeps the InterfaceConfig.h defaults.
	{
		const defaults = new CoreSettings();
		setVFSConfig({
			CaseSensitive: config.CaseSensitive ?? defaults.CaseSensitive,
			AbsoluteGemRBPath: config.AbsoluteGemRBPath ?? defaults.AbsoluteGemRBPath,
		});
	}
	// InterfaceConfig.h:48 / Interface.cpp:281 — CachePath is the parsed config's value; the
	// in-memory cache uses it as the entry prefix. Keeping the built-in default here is what the
	// port did before (a hard-coded "Cache"), so a host-supplied path never reached the cache.
	setCachePath(config.CachePath ?? new CoreSettings().CachePath);
	// Interface.cpp:305–312 clears CachePath at startup unless KeepCache is set.
	// The in-memory cache survives a host-side reboot in the same JS realm.
	// StupidityDetector(CachePath) (:309–311) has no subject here: the port's CachePath is the
	// in-memory FileCache map, which only ever holds what the engine itself wrote, so there is
	// no directory to hold alien files (recorded deviation, wave-16 W16-S1-04).
	if (!config.KeepCache) cacheDirectory.clear();
	const { scheduler, key, gameType, resourceManager } = await createGameSources(
		filesystem,
		config,
		{
			compression,
			logger,
			userProfilePath,
			autodetect: (mounted) => runAutodetect(config.GamePath ?? "", mounted),
		},
	);
	// bg2/Autodetect.py:18–29 — the classic demo's two loose fonts. The probe lives in the
	// ported module (GUIScripts/Autodetect.js) and `GameType=auto` already ran it; an
	// explicit bg2 still has to, because the same module body is what sets `BG2Demo`
	// (`:25–29`). Its hint is simply ignored here — the type was given, not detected.
	// GameCheck.IsBG2 (GameCheck.py:36–37) — the family test has one home; only gameType is
	// needed here, before GameData exists.
	const isBg2Game = isBG2({ gameType });
	// Main.py:57–58 — `if GameCheck.IsBG2(): FixRaceTable()`, the ToBEx `racetext.2da` repair.
	// It runs before anything reads the table (Interface::LoadGame's RACETEXT load and
	// CharGen's GetRaceRowName), and only on classic BG2, exactly as upstream guards it.
	if (isBg2Game) {
		fixRaceTable({
			getSystemVariable: (index) => guiGetSystemVariable(index, { config }),
			readTextFile: createLooseTextReader(filesystem),
		});
	}
	if (isBg2Game && config.gameType && config.gameType !== "auto")
		runAutodetect(config.GamePath ?? "", resourceManager);
	// `isBg2Demo()` is the ported bg2/Autodetect.py probe (BG2Demo flag), not GameCheck's
	// IsBG2Demo attribute read — the name collision is upstream's.
	const bg2Demo = isBg2Game && isBg2Demo();
	// Interface::TLKEncoding (Interface.cpp:1611–1634) — one law for every text read (r2055).
	const textEncodingLabel = () => textEncodingLabelFor(gameType, config.Encoding);
	if (key) {
		logger.message(
			"Boot",
			"game sources opened: {} resources keyed (chitin.key)",
			key.resourceCount,
		);
	} else {
		logger.message(
			"Boot",
			"game sources opened without chitin.key — using loose data/override sources",
		);
	}
	// Plugins load with the config already parsed: the "tmp/file logger" initializer
	// always attaches a GemRB.log writer — <GamePath> first, <CachePath> as the fallback,
	// else the WARNING (Logging.cpp:98–118). A reboot replaces the previous boot's writer
	// (port addition, rule 21: the sink buffers text, so the old one must not be retained).
	if (gemrbLogWriter) removeLogWriter(gemrbLogWriter);
	gemrbLogWriter = addGemRBLog({
		gamePath: config.GamePath ?? "",
		cachePath: CachePath,
		pathJoin,
		openWrite: openLogFileSink,
	});
	// The feature table is read lazily: bootEngine fills the canonical store below, and a host may
	// inject `hasFeature`, so the cache asks at decode time rather than at construction.
	// Port addition (AREAFILM-1): the films of the Enhanced Edition areas, where the host can decode them
	const areaFilms =
		openAreaFilm &&
		new AreaFilms(openAreaFilm, (ref) => scheduler.hasSync(ref, SClassID.IE_WBM_CLASS_ID));
	const cache = createResourceCache(scheduler, {
		logger,
		compression,
		getMilliseconds,
		hasFeature: (flag) => (hasFeature ?? interfaceHasFeature)(flag),
		gameType,
	});
	// Repeated in-process boot: release the previous boot's memoized resource bytes.
	if (activeResourceCache && activeResourceCache !== cache) activeResourceCache.dispose?.();
	activeResourceCache = cache;
	// No boot prefetch: GemRB loads every table/IDS/item/creature on first use
	// (GameData::LoadTable, ResourceManager::GetResourceStream); the cache does the same.

	// Interface::LoadGemRBINI (Interface.cpp:1498–1596, called at :427): the game type's
	// gemrb.ini `[resources]` sets every GFFlags feature, read through the search path, which
	// mounts only the game's own unhardcoded/<GameType> set (r1693). A host may still inject
	// `hasFeature` (tests).
	const gameIni = loadGemRBINI(gameType, logger, scheduler);
	// config fills config.GameName from [resources] WindowTitle (Interface.cpp:1550–1558)
	const features = loadGemRBFeatures(gameIni, config);
	// Interface::GameFeatures canonical store (Interface.h:705)
	setGameFeatures(features);
	// LoadGame arms Interface::DeathVarFormat (:586–588) — IWD2's "_DEAD{}" when the
	// game has the feature; default SPRITE_IS_DEAD{} (:171).
	setDeathVarFormatFromFeature(interfaceHasFeature);
	// A host may still inject `hasFeature` (tests); otherwise the canonical store.
	const hf = hasFeature ?? ((flag) => interfaceHasFeature(flag));
	// Interface::AudioDriver canonical store (Interface.h; GetAudioDrv (Interface.cpp:1320–1323))
	// Interface::AudioSettings canonical store (GetAudioSettings (Interface.cpp:1325–1328)) — the
	// mixer channels and playback presets (core/Audio/AudioSettings.js). The
	// dictionary arrives through the DI seam (AudioSettings.cpp:87,102).
	const audioSettings = new AudioSettings({ dictionary: getDictionary() });
	setAudioSettings(audioSettings);
	/**
	 * The engine's screen size — GemRB's `config.Width`/`config.Height`
	 * (InterfaceConfig.h:81–82 defaults 640×480). Upstream's config is a populated
	 * CoreSettings, so the pair is never 0: the configured resolution (or the game's own
	 * from its ini) is also the size the video display is built at (Interface.cpp:705),
	 * and it seeds both AudioSettings::SetScreenSize (:1146) and the GameControl region
	 * (:705).
	 *
	 * This port's hosts hand boot a PARTIAL config (apps/game passes worldMap/globalScript
	 * only), so the value comes from the config when set, else the display the host
	 * actually created (video.screenSize — the number a GemRB.cfg `Width`/`Height` would
	 * carry), else GemRB's default. Reading it as `config.Width ?? 0` gave 0×0, which made
	 * AudioSettings' mute distance 0 (AudioSettings.cpp:183,188,:223,228): every spatial
	 * sound then reached SDL_mixer as Mix_SetPosition(distance 255) → `distance_f = 0`, so
	 * each sample was scaled to silence. That silenced spells, swings, hits, missiles and
	 * spatial voices while streamed music and the non-spatial dialog/GUI presets played.
	 */
	const engineScreenSize = () => {
		const defaults = new CoreSettings(); // InterfaceConfig.h:81–82
		return {
			width: config.Width || video?.screenSize?.w || defaults.Width,
			height: config.Height || video?.screenSize?.h || defaults.Height,
		};
	};
	// Interface::InitAudio (Interface.cpp:1096–1106). The host links SDL2 + SDL_mixer
	// (`audio` is an @gemrb-js/sdl API object, AGENTS.md rule 23) and GemRB's SDLAudio plugin is
	// the driver (plugins/SDLAudio/SDLAudio.js). Upstream throws when the driver fails to
	// load or init; the headless harness runs without one and says so (rule 12).
	let audioBackend = null;
	// A JS process may boot the engine again; ~Interface releases the old driver first
	// (~SDLAudioBackend: Mix_CloseAudio, and ChannelManager's statics are process-wide).
	interfaceGetAudioDrv()?.destructor?.();
	setAudioDriver(null);
	if (audio) {
		// Interface::InitAudio's driver step (:1097–1106) — the same law initAudio runs.
		// Deviation: upstream throws; the headless-tolerant boot logs and carries on.
		try {
			audioBackend = initAudioDriver({
				config,
				getAudioDriverImpl: () => new SDLAudioBackend(audio),
			});
		} catch (err) {
			audioBackend = null;
			logTo(
				logger,
				LOG_LEVEL.ERROR,
				"Core",
				`Failed to initialize sound driver: ${err?.message ?? err}`,
			);
		}
	} else {
		// No audio device: install GemRB's `none` driver (plugins/NullSound, PLUGIN_DRIVER
		// (NullSound, "none"), NullSound.cpp:29) instead of a bare null, so every audio call
		// keeps upstream's "accepts and drops" contract (wave-13 S1-09).
		audioBackend = new NullSound();
		logTo(logger, LOG_LEVEL.WARNING, "Core", "No Audio Driver Available (headless harness).");
	}
	setAudioDriver(audioBackend);
	// Interface::InitVideo (Interface.cpp:1084–1093): the host's video proxy is the
	// driver plugin (PluginLoader 'replaced' — ES-module seam). Upstream throws on a
	// missing driver; the headless harness has no video plugin yet, so boot logs a
	// WARNING instead (recorded deviation — rule 12 keeps it loud).
	if (video) {
		// Interface::InitVideo (:1084–1093) is the live law: the driver is picked through
		// the seam and Init() must succeed (upstream throws, and so do we).
		initVideo({ config, getDriver: () => video });
		// Interface::CreateDisplay (Interface.cpp:458–466) — the engine asks the driver for
		// the display, with the title LoadGemRBINI built above. Upstream passes
		// `Size(config.Width, config.Height)`, `config.Bpp`, the "Full Screen" var,
		// `config.GameName` and `config.CapFPS == 0`; this host's canvas *is* the window, so
		// the pixel size is the driver's own `screenSize` (the documented partial-config rule
		// above) while every other argument is upstream's. The call is optional-chained
		// because the headless harness injects a video proxy without a display seam.
		// vars.Get("Full Screen", 0) (Interface.cpp:451, with the default applied by Get)
		const fullScreen = Number(getDictionary()?.get?.("Full Screen", 0) ?? 0);
		const displaySize = getVideoDriver()?.screenSize ?? engineScreenSize();
		const displayResult = getVideoDriver()?.createDisplay?.(
			{ w: displaySize.w, h: displaySize.h },
			config.Bpp ?? 32,
			fullScreen,
			config.GameName ?? GEMRB_STRING,
			(config.CapFPS ?? 0) === 0,
		);
		// if (createDisplayResult == GEM_ERROR) ThrowException("Cannot initialize shaders.")
		// (:465–467) — a driver that cannot build its display cannot draw, so upstream
		// refuses to continue. Reached only when the seam answered (a headless proxy
		// without one answers undefined and skips the check).
		if (displayResult === GEM_ERROR) throwException("Cannot initialize shaders.");
		// Interface::Interface (Interface.cpp:404–405): `if (!config.UseAsLibrary) fogRenderer =
		// std::make_unique<FogRenderer>(config.SpriteFoW)` — the engine owns the fog renderer.
		// Every host used to build its own (the web host did; the CHU harness did not, so its
		// map previews logged "fog renderer missing"). Its BAM cells resolve lazily through the
		// cache, like every other `gamedata->GetFactoryResource`.
		if (!config.UseAsLibrary) {
			setFogRenderer(
				new FogRenderer(Boolean(config.SpriteFoW), {
					videoDriver: getVideoDriver(),
					getFactoryResource: (ref) => cache.peekBamFactory(ref),
				}),
			);
		}
	} else {
		logTo(logger, LOG_LEVEL.WARNING, "Core", "No Video Driver Available (headless harness).");
	}
	// Interface.cpp:322–325 (Setup, after InitVideo): touch-input probe into the
	// EventMgr static, double-click/repeat delays, and GC debug flags.
	setupInputStatics(config);
	Spellbook.initializeSpellbook(hf); // static book-type init (Spellbook.cpp:42–55)

	// --- game clock (Interface.cpp:896–917 ReadGameTimeTable) ---
	const timeStruct = new TimeStruct();
	const gametime = cache.peekTable("gametime");
	if (gametime) {
		const gt = new Table(gametime, "gametime");
		timeStruct.readGameTimeTable((row, col) => gt.queryFieldUnsigned(row, col));
	} else {
		// The caller throws when the table is missing (Interface.cpp:619–624
		// `ThrowException("Failed to read game time table...")`); the port substitutes
		// the vendored BG2 table for a plain boot, so it must say so (rule 12).
		logger.warning(
			"Core",
			"gametime.2da is unavailable: falling back to the vendored BG2 day/night table",
		);
		Object.assign(timeStruct, bg2TimeStruct());
	}

	// --- TLK string cache: async dialog.tlk reads bridged to the sync getString seam ---
	const {
		prefetchString,
		getString: rawString,
		getString2: rawString2,
		hasAltTlk,
		getLanguage: tlkLanguage,
		getEntry: tlkEntry,
	} = createTlkStringCache(filesystem, {
		logger,
		// Interface.cpp:504–507 — the EE layout is <GamePath>/<GameLanguagePath>/dialog.tlk
		languagePath: config.GameLanguagePath ?? "lang/en_US",
		// Interface::TLKEncoding (Interface.cpp:1611–1634) — one law for every text read
		textEncoding: textEncodingLabel,
	});
	// core->GetString(strref, flags) → TLKImporter::GetString (TLKImporter.cpp:356): tag
	// resolution for RESOLVE_TAGS or entries flagged with tokens. The importer needs the game
	// tables, so until it exists (early boot) strings come back raw.
	let tlkImporter = null;
	// Interface.cpp:518–538 — `core->stringMgr2`, the alternate (female) talk table.
	// Upstream falls back to the main manager when dialogf.tlk is missing, which is
	// the same text, so the seam is null in that case (the cache already logged the
	// two ERRORs). With one, every ALTREF strref (strref & 0x0100000) resolves here.
	const altStringSeams = hasAltTlk() ? { getString: (ref) => rawString2(ref) } : null;
	// Interface::GetString (Interface.cpp:1355–1374) — canonical law: "Strref On"
	// from the dictionary, ALL_STRINGS_TAGGED forcing RESOLVE_TAGS, ALTREF routing
	// to the alternate TLK (Interface.cpp:518–538, `strings2` — W10-SVC-2).
	const getString = (strref, flags = 0) =>
		interfaceGetString(strref, flags, {
			getStringFrom: (r, f) => (tlkImporter ? tlkImporter.getString(r, f) : rawString(r)),
			dictionary,
			hasFeature: hf,
			strings2: altStringSeams,
		});
	// HCStrings → TLK strref mapping (DisplayMessage::StrRefs, strings.2da; DisplayMessage.cpp:112–118).
	// HCStrings enum values are indices into this table, NOT direct TLK strrefs. strRefs is loaded
	// once gameData exists; until then hcString falls back to the raw index.
	const strRefs = new StrRefs();
	const hcString = (idx, speaker = null) =>
		getString(strRefs.loadedTable ? strRefs.get(idx, speaker) : idx);

	/** HCStrings index → text, fetching the TLK entry first (UI feedback for refusals). */
	const getHCStringAsync = async (idx) => {
		const ref = strRefs.loadedTable ? strRefs.get(idx, null) : idx;
		await prefetchString(ref).catch(() => "");
		return hcString(idx);
	};

	// --- feedback seams (DisplayMessage) — the host subscribes via eng.onDisplayString ---
	const feedback = { onString: null };
	const diagnostics = { onEvent: null };
	const emitDebugEvent = (event) => {
		logDebugEvent(logger, event);
		diagnostics.onEvent?.(event);
	};
	const emitString = (text, actor, presentation) => {
		if (text) feedback.onString?.(text, actor, presentation);
	};
	let scriptTextQueue = Promise.resolve();
	// Actions.cpp:1656–1671/1750–1788 pass (target, strref, flags), not
	// (text, actor). Resolve TLK asynchronously in dispatch order and carry
	// DS_HEAD/DS_AREA into the source's overhead queue (GSUtils.cpp:517–522).
	// Canonical DisplayStringCore (GSUtils.cpp:470–559): console limb through
	// displaymsg, head/area limb through Scriptable.overHead. The TLK text is
	// async here (platform boundary), so the limbs run after the prefetch; the
	// sound length is computed synchronously from the WAV/ACM header — the
	// upstream plugin reports it the same way, so DS_WAIT/DS_CIRCLE land now.
	// AudioPlayback (core/Audio/Playback.js) is created once GameData exists; the
	// seams below read it lazily (Playback.cpp:94–178).
	let audioPlaybackRef = null;
	// Shared audio seam: AudioSettings presets + AudioPlayback canonical play
	// (Playback.cpp:94–178); used by DisplayString AND Projectile::MissileSound
	// (Projectile.cpp:327–332) — projectile sounds take the same canonical path.
	const audioSvc = {
		settings: audioSettings, // AudioSettings presets (AudioSettings.cpp:105–234)
		playback: {
			// AudioPlayback is the canonical path (Playback.cpp:94–178). Before GameData
			// creates it nothing can play (no driver buffer yet); the header length still
			// answers the speech-wait callers (GSUtils.cpp:542–551).
			play: (path, config) => {
				if (audioPlaybackRef) return audioPlaybackRef.play(upper(path), config);
				const key = upper(path);
				const bytes = readSoundBytesSync(scheduler, key, logger);
				if (!bytes) return null;
				const ms = soundDurationMs(bytes);
				logTo(
					logger,
					LOG_LEVEL.DEBUG,
					"Core",
					`${key}: played before AudioPlayback exists — silent`,
				);
				return { getLengthMs: () => ms };
			},
			playSpeech: (path, config, interrupt) => {
				if (audioPlaybackRef) return audioPlaybackRef.playSpeech(upper(path), config, interrupt);
				const key = upper(path);
				const bytes = readSoundBytesSync(scheduler, key, logger);
				if (!bytes) return 0;
				const ms = soundDurationMs(bytes);
				logTo(
					logger,
					LOG_LEVEL.DEBUG,
					"Core",
					`${key}: speech before AudioPlayback exists — silent`,
				);
				return ms;
			},
		},
		// core->audioSpatialMonitor (Interface.h) — ScriptedAnimation::UpdateSound
		// re-positions a playing VVC sound through it (ScriptedAnimation.cpp:531–534);
		// a getter because the monitor is created after this literal (r1648 W10-FXA-1).
		get spatialMonitor() {
			return getAudioSpatialMonitor();
		},
	};
	const displayStringSvc = () => ({
		dictionary,
		hasFeature: hf,
		getStringBlock: (strref) => tlkImporter?.getStringBlock(strref, STRING_FLAGS.RESOLVE_TAGS),
		displaymsg,
		audio: audioSvc,
		time: timeStruct,
		// ScreenFlags::Cutscene is bit 2 (ScreenFlags.h); & must bind after the shift.
		inCutScene: () => ((coreGameControl?.getScreenFlags?.() ?? 0) & (1 << 2)) !== 0,
		inDialog: () => coreGameControl?.inDialog?.() ?? false,
	});

	const displayScriptString = (target, strref, flags = 0) => {
		if (typeof target === "number" && strref === undefined) {
			emitString(`Experience: ${target}`, null);
			return;
		}
		if (!Number.isInteger(strref) || strref < 0 || strref === 0xffffffff) return;
		scriptTextQueue = scriptTextQueue
			.then(async () => {
				// rule 12 (w9 L-4): a best-effort prefetch must not swallow its rejection.
				await prefetchString(strref).catch((err) =>
					logTo(
						logger,
						LOG_LEVEL.DEBUG,
						"Core",
						`string prefetch ${strref}: ${err?.message ?? err}`,
					),
				);
				displayStringCore(target, strref, flags, null, displayStringSvc());
			})
			// W10-SVC-3: upstream is synchronous (Interface.cpp:1354–1373), so a throw in
			// the display limb must not end the chain — a rejected chain stays rejected, and
			// every later script/overhead string was dropped for the rest of the session
			// (plus an unhandled rejection). Absorb it here (rule 12: log it).
			.catch((err) =>
				logTo(
					logger,
					LOG_LEVEL.ERROR,
					"Core",
					`DisplayString ${strref}: ${err?.stack ?? err?.message ?? err}`,
				),
			);
	};

	// --- effect opcode registry (Globals::Init + EffectQueue.cpp:34–136) ---
	// Registration happens after the Game exists: buildFxOpcodes spreads ctx into
	// each handler closure, so ctx.game must already be the live Game.
	const registry = new OpcodeRegistry();
	const gameRef = { game: null }; // filled below; service closures read it lazily
	/** Interface::GetWorldMap (Interface.cpp:1299–1313) — canonical Interface.js
	 * store: FindAndSetCurrentMap (mutates!) then GetWorldMap(index). */
	function worldMapFor(area) {
		return getWorldMapForArea(area ?? game.currentArea);
	}

	/** GemRB.CreateMovement (GUIScript.cpp:2774–2790) — the binding keeps the one copy
	 * of the travel law (`plugins/GUIScript`:createMovement), which the GUI scripts
	 * reach as `svc.CreateMovement`; the boot API re-exposes it for the host (rule 11:
	 * no second implementation). */
	function createMovement(area, entrance, direction = 0) {
		return guiCreateMovement(guiScript, area, entrance, direction);
	}
	const fxctx = {
		hasFeature: hf,
		roll: interfaceRoll, // core->Roll(dice,sides,add) — NOT uniform RAND
		resolveEffect: (ref) => registry.resolveEffect(ref),
		// Opcodes[].Flags (EffectQueue.cpp:1239) — Item/Spell.getEffectBlock's
		// EFFECT_PRESET_TARGET target override (Item.cpp:76, Spell.cpp:269) reads it
		// through the services it is handed, and the opcode handlers spread this ctx.
		opcodeFlags: (op) => registry.getOpcodeFlags(op),
		game: null, // assigned once the Game is constructed
		gameData: null,
		time: timeStruct,
		getCasterObject: (fx) => gameRef.game?.getActorByGlobalID(fx.CasterID) ?? null,
		// FXOpcodes.cpp:1402–1412 — the gemrb hitter extension (Parameter3)
		addHitterTrigger: (target, caster) => applyHitterExtension(target, caster),
		// --- the `core->`/`displaymsg->` reach of the opcode handlers. Every one was unset
		// until 2026-11-20, so the handlers' `ctx.x?.()` calls silently did nothing. ---
		// Interface::SummonCreature (Interface.cpp:1696–1833): ops 67, 127, 151, 331
		summonCreature: (...args) =>
			summonCreature(
				{
					get game() {
						return gameRef.game;
					},
					get gameData() {
						return gameData;
					},
					applyEffect: (fx, target, caster) => actorServices.applyEffect(fx, target, caster),
					createEffect: (ref, p1, p2, timing) =>
						new EffectQueue(fxServices).createEffect(ref, p1, p2, timing),
					displayConstantString: (idx) => emitString(hcString(idx), null),
					defaultTicksPerSec: timeStruct.defaultTicksPerSec,
				},
				...args,
			),
		// Interface::ApplySpell / ApplySpellPoint / ApplyEffect (Interface.cpp:3646–3687)
		applySpell: (ref, target, caster, level) => spellCore.applySpell(ref, target, caster, level),
		applySpellPoint: (ref, map, pos, caster, level) =>
			spellCore.applySpellPoint(ref, map, pos, caster, level),
		applyEffect: (fx, target, caster) => actorServices.applyEffect(fx, target, caster),
		// the audio player's Play (sounds are a no-op seam for now; a strref's sound is skipped)
		playSound: (ref, pos, preset, channel) => {
			if (typeof ref === "string") playSoundRes(ref, { pos, preset, channel });
		},
		getString: (strref) => getString(strref),
		personalDistance: (a, b) => personalDistanceScriptables(a, b),
		// DisplayStringCore(target, str, flags) (GSUtils.cpp:470–559): the flags decide the limb
		// (console vs head/area), so the seam takes them from the call site like upstream does —
		// a hardcoded DS_HEAD here silently ignored every caller's flags (r1476).
		displayStringCore: (target, strref, flags = 0) => displayScriptString(target, strref, flags),
		// displaymsg->DisplayStringName(ref, color, speaker, flags) (DisplayMessage.cpp:343–348)
		displayStringName: (ref, color, target, flags = 0) =>
			displaymsg.displayStringNameRef(ref, color, target, flags),
		// displaymsg->DisplayConstantStringName(stridx, color, speaker) (DisplayMessage.cpp:302–316):
		// upstream's own signature, so the opcode handlers pass exactly what their C++ call sites
		// pass and the text goes through the real DisplayMessage — speaker name, colour and the
		// personalized SRefs.Get(stridx, speaker) resolution. The old name-keyed
		// `(target, "Charmed")` seam was a home-grown stand-in: it skipped DisplayMessage entirely
		// and it silently mis-read every IWD handler, which already passes (ref, color, target).
		displayConstantStringName: (ref, color, target) =>
			displaymsg.displayConstantStringName(ref, color, target),
		// DisplayConstantStringNameString(stridx, color, stridx2, speaker) (:277–290):
		// "<name>: <a> <b>"
		displayConstantStringNameString: (ref, color, ref2, target) =>
			displaymsg.displayConstantStringNameString(ref, color, ref2, target),
		// DisplayStringCoreVC(target, vc, DS_HEAD) (GSUtils.cpp:436–468)
		displayStringCoreVC: (target, vc) => displayStringCoreVC(target, vc, DSF.HEAD),
		// GameScript::EvaluateString (GameScript.cpp:2015–2048)
		evaluateString: (sender, text) => script?.runtime.evaluateString(sender, text) ?? 0,
		// GameScript::TimeOfDay's band law over core->Time.GetHour(core->GetGame()->GameTime)
		// (Triggers.cpp:3975–3991) — the COND_TIMEOFDAY conditional passes
		// `fx->IsVariable` as int0Parameter and nothing else (FXOpcodes.cpp:6619–6624).
		timeOfDay: (which) => timeOfDay(timeStruct.getHour(game?.gameTime ?? 0), which),
		// GlobalTimer::SetScreenShake (GlobalTimer.cpp:268–280)
		setScreenShake: (x, y, count) => timer.setScreenShake(new Point(x, y), count),
		// fx_sparkle → Map::Sparkle (FXOpcodes.cpp:2298): Parameter3 is the FragAnimID,
		// Zpos keeps its default
		sparkle: (map, duration, color, type, pos, fragAnimID) =>
			map.sparkle(duration, color, type, pos, fragAnimID),
		// Interface::SetEventFlag and the dictionary the GUI scripts read
		setEventFlag: (flag) => {
			setEventFlag(flag);
		},
		setDictionary: (entries) => {
			for (const [k, v] of Object.entries(entries)) dictionary.set(k, v);
		},
		// ProjectileServer::GetProjectileByIndex (fx_alter_animation's spell hit)
		getProjectileByIndex: (idx) => projectileServer.getProjectileByIndex(idx),
		getProjectileByName: (name) => projectileServer.getProjectileByName(name),
		// core->SetCutSceneMode and a GameScript(resRef, game)->EvaluateAllBlocks() (fx_cutscene2)
		setCutSceneMode: (mode) =>
			interfaceSetCutSceneMode(mode, {
				gameControl: coreGameControl,
				runGUI: (m, f) => runGUIScript(m, f),
				game: gameRef.game, // CS_HIDEGUI (Interface.cpp:1846–1848)
			}), // Interface.cpp:2440–2453
		runScript: (ref) => script?.runtime.startCutScene(ref, gameRef.game, 0),
		// fx_teleport_to_target's GetAllObjects(map, target, [ENEMY], GA_NO_DEAD) (FXOpcodes.cpp:7561–7564)
		getEnemies: (map, target) => {
			const object = script?.textCompiler.generateAction("Attack([ENEMY])")?.objects[1];
			if (!object) return [];
			const tgts = script.runtime.matching.getAllObjects(map, target, object, GA.NO_DEAD, false);
			const out = [];
			for (let i = 0; i < (tgts?.Count() ?? 0); i++) {
				const t = tgts.GetTarget(i, 0 /* ST_ACTOR */);
				if (t) out.push(t);
			}
			return out;
		},
		// Actor::CopySelf (Actor.cpp:10738–10794): Mislead / Project Image / Simulacrum
		copySelf: (target, mislead) => target.copySelf(mislead),
		querySlot: (idx) => interfaceQuerySlot(idx),
		querySlotEffects: (idx) => interfaceQuerySlotEffects(idx),
		// fx_set_panic_state's flight (FXOpcodes.cpp:1903–1923): "a simplified Actor::Panic"
		panicFlee: (_owner, target, fx) =>
			panicFleeCore(target, fxctx.getCasterObject(fx), {
				game: gameRef.game,
				vbSpecialCount: gameData.getVBData("SPECIAL_COUNT"),
				compiler: script?.textCompiler ?? null,
				iwdMapDimensions: hf(GFFlags.IWD_MAP_DIMENSIONS),
				roundSize: timeStruct.round_size,
			}),
	};

	// Interface.cpp:3689–3717 ApplyEffectQueue canonical in Interface.js — immunity
	// check, bounce redirect onto an actor caster, owner set, AddAllEffects at the
	// effect's own coordinates (-1,-1 sentinel).
	const applyEffectQueueCore = (queue, actor, caster, p = { x: -1, y: -1 }) =>
		interfaceApplyEffectQueueAt(queue, actor, caster, p, {});

	// EffectQueue dispatch services shared by every actor/projectile queue.
	const fxServices = {
		// rule-12 seam for handler-side warnings (e.g. the iwd2-only
		// powerWordStunIwd2 delegate drop in fxSetStun).
		log: (level, category, message) =>
			logTo(logger, parseLogLevel(level, LOG_LEVEL.MESSAGE), category, message),
		resolveEffect: (ref) => registry.resolveEffect(ref),
		getOpcodeDesc: (op) => registry.getOpcodeDesc(op),
		opcodeFlags: (op) => registry.getOpcodeFlags(op),
		getGameTime: () => gameRef.game?.gameTime ?? 0,
		defaultTicksPerSec: timeStruct.defaultTicksPerSec,
		// Globals::Init latches (EffectQueue.cpp:67–68) — the queue-side twins of the
		// per-actor svc pair (Actor.js svc(): `third`/`iwd2fx`/`pstflags`). They were
		// supplied NOWHERE here, so every `svc().pstflags`/`svc().iwd2fx` branch inside
		// applyEffect (PST duration override), checkResistances (antimagic), the 3ed MR
		// roll and checkSaves (evasion) read `undefined` → false, i.e. the 2ed law ran on
		// IWD2/PST too. Latent on BG2:EE (iwd2fx is IWD2-only, includes/globals.h:70).
		pstflags: hf(GFFlags.PST_STATE_FLAGS),
		iwd2fx: hf(GFFlags.ENHANCED_EFFECTS),
		// gamedata->GetSpellProt (EffectQueue.cpp:2385) — without it
		// checkIWDTargeting bailed on its first line and the whole IWD/EE splprot ids
		// matcher was dead (the queue logs the miss once; this is the supplier).
		getSpellProt: (idx) => gameData.getSpellProt?.(idx) ?? null,
		// EffectQueue.cpp:2408 — core->Time.GetHour, the DAYTIME targeting row
		getHour: (time) => timeStruct.getHour?.(time) ?? 0,
		// EffectQueue.cpp:2454 — game->GetGlobal("CHAPTER", 0), the CHAPTER_CHECK row
		getGlobal: (key, fallback) => gameRef.game?.getGlobal?.(key, fallback) ?? fallback ?? 0,
		roll: interfaceRoll, // dice semantics (checkLevel DICED, RandomValue, MR rolls)
		hasFeature: hf,
		getCasterObject: (fx) => gameRef.game?.getActorByGlobalID(fx.CasterID) ?? null,
		// core->GetGameControl() (Interface.h) — fx_reveal_tracks' SetTracker call (FXOpcodes.cpp:7952–7957)
		getGameControl: () => coreGameControl,
		getActors: (party) => {
			const map = gameRef.game?.getCurrentArea();
			if (!map) return [];
			return party ? map.actors : map.actors.filter((a) => !a.InParty);
		},
		getParty: () => gameRef.game?.pcs ?? [],
		attackedBy: (target, attacker) => target.attackedBy?.(attacker),
		// EffectQueue.cpp:1246 — displaymsg->DisplayStringName(ed.Strref, WHITE, target, SOUND)
		displayStringName: (ref, color, speaker, flags) =>
			displaymsg.displayStringNameRef(ref, color, speaker, flags),
		// EffectQueue.cpp:989,1055,1060 — displaymsg->DisplayConstantStringName(ref, color, actor);
		// the seam keeps upstream's argument order so a call site cannot drop one silently.
		displayConstantStringName: (ref, color, actor) =>
			displaymsg.displayConstantStringName(ref, color, actor),
		// (EffectQueue.cpp:1682–1694's removal feedback uses the loadTable /
		// displayRollStringName seams defined further down this same object — w9-EFFECTS-2.)
		getSpell: (ref) => gameData.getSpell(ref, true),
		// RemoveAllEffects by source releases the lookup (EffectQueue.cpp:1472).
		freeSpell: (spell, ref, free) => gameData.freeSpell(spell, ref, free),
		// core->GetString for the RESOURCE token (FXOpcodes.cpp:8288)
		getString: (strref) => getString(strref),
		// core->GetEffect (Interface.cpp:3719–3734) — AddWeaponEffects (EffectQueue.cpp:2037)
		getEffect: (ref, level, p) =>
			interfaceGetEffect(String(ref), level, p ?? new Point(), { gamedata: gameData }),
		// Spell::GetEffectBlock's queue factory + application seam (Spell.cpp:295–340) —
		// the IWD opcode handlers read these from the fx context and were falling into
		// their logged NOT_APPLIED path (IWDOpcodes.cpp:2473–2476,2693; wired r1455).
		getProjectileByIndex: (idx) => projectileServer.getProjectileByIndex(idx),
		makeQueue: () => new EffectQueue(fxServices),
		applyEffectQueue: applyEffectQueueCore,
		// EffectQueue::CreateUnsummonEffect (EffectQueue.cpp:390–405) and
		// Interface::GetListFrom2DA (Interface.cpp:4141–4148) — the IWD summon /
		// entropy-shield handlers reach them through the fx context (r1455).
		createUnsummonEffect: (fx) => new EffectQueue(fxServices).createUnsummonEffect(fx),
		getListFrom2DA: (ref) => interfaceGetListFrom2DA(gameData, ref),
		// r1456: the remaining ctx.* reach of the IWD opcode handlers, all previously
		// undefined on fxctx (direct ctx.x() calls would throw; ctx.x?.() silently
		// no-oped — rule 12): SeeCore/GetSpellDistance (GSUtils.cpp), WithinPersonalRange
		// (GSUtils.cpp), TimeStruct.round_sec, the dictionary Get/Set (Interface.cpp:
		// 2012–2019), EffectQueue::CreateEffectCopy/:CheckIWDTargeting (:405/:2380–2470),
		// DisplayMessage::DisplayRollStringName, and core->GetGame.
		seeCore: (sender, trigger, flags) => seeCore(sender, trigger, flags, script?.runtime),
		getSpellDistance: (res, sender, pos) => getSpellDistance(res, sender, pos),
		withinPersonalRange: (a, b, dist) => withinPersonalRange(a, b, dist),
		roundSec: () => timeStruct.round_sec,
		getGame: () => gameRef.game,
		getDictionaryValue: (key, def = 0) => dictionary.get(key) ?? def,
		setDictionaryValue: (key, value) => dictionary.set(key, value),
		createEffectCopy: (fx, op, p1, p2) =>
			new EffectQueue(fxServices).createEffectCopy(fx, op, p1, p2),
		checkIWDTargeting: (owner, target, value, type, fx) =>
			new EffectQueue(fxServices).checkIWDTargeting(owner, target, value, type, fx),
		displayRollStringName: (stridx, color, speaker, ...args) =>
			displaymsg.displayRollStringName(stridx, color, speaker, ...args),
		// r1456 tail: EffectQueue::CreateEffect (:356–363), Interface::GetResRefFrom2DA
		// (Interface.cpp:4106), GameData::LoadTable, TimeStruct.turn_sec, config UseAsLibrary.
		createEffect: (op, p1, p2, timing) =>
			new EffectQueue(fxServices).createEffect(op, p1, p2, timing),
		getResRefFrom2DA: (ref) =>
			interfaceGetResRefFrom2DA(ref, { loadTable: (name) => gameData.loadTable(name) }),
		loadTable: (name) => gameData.loadTable(name, true),
		turnSec: () => timeStruct.turn_sec,
		// core->config.UseAsLibrary is a bool member (InterfaceConfig.js:177 reads it from
		// the INI); one shape for every reader — handlers and Importers test the value,
		// IWDOpcodes.cpp:1083 included (r2060, one-law sweep).
		useAsLibrary: Boolean(config.UseAsLibrary),
		gameData: null, // filled below
	};

	// Sound seam — AudioPlayback::Play → GetBuffer (Playback.cpp:94–122,186–205): the
	// SoundMgr resource is read synchronously before the driver is involved, so a
	// missing sound logs ResourceManager's WARNING (ResourceManager.cpp:221–224) even
	// with a null audio driver, and plays nothing. Decoding is the host's job.
	// The result is Play's handle, or null: PlayWalkSound waits its length before the next
	// footstep (Actor.cpp:4745–4752), a spoken line moves the speaker's mouth for it
	// (Actor.cpp:3951–3957) and ReactToDeath reports it (Actor.cpp:3662–3664). This used to
	// answer 0 for every sound, so footsteps restarted on every update (WALK-SND-1, r2197).
	const playSoundRes = (ref, opts = {}) => {
		if (!ref) return null;
		const key = upper(ref);
		const bytes = readSoundBytesSync(scheduler, key, logger);
		if (!bytes) return null;
		// opts carries Pos/preset/channel from the engine call site: AudioPlayback::Play
		// (Playback.cpp:61–87) — with a position the by-channel/spatial-voice preset,
		// otherwise the named preset.
		if (!audioPlaybackRef) {
			logTo(logger, LOG_LEVEL.DEBUG, "Core", `${key}: no AudioPlayback yet — silent`);
			return null;
		}
		return opts.pos
			? audioPlaybackRef.playAt(key, opts.preset, opts.channel ?? 0, opts.pos)
			: audioPlaybackRef.playPreset(key, opts.preset, opts.channel ?? 0);
	};

	// PlayDefaultSound(index, channel) (Audio.cpp): defsound.2da column 0 at row `index`; '*' = none.
	// The channel picks the ScreenAction preset (Playback.cpp:124–127), so dropping it played
	// every GUI/action sound on channel 0 (Narrator) instead of the caller's channel.
	const playDefaultSoundIdx = (index, channel = 0) => {
		if (audioPlaybackRef) return audioPlaybackRef.playDefaultSound(index, channel) ?? null; // :124–127
		const ref = cache.peekTable("DEFSOUND")?.queryField(index, 0);
		if (ref && ref !== "*") playSoundRes(ref);
	};

	// DisplayStringCoreVC (GSUtils.cpp:436–468) — canonical GSUtils.js law; the
	// verbal constant is the actor's strref when it has one, else the soundset
	// WAV through the audio seam.
	const displayStringCoreVC = (sender, vc, flags = 0) =>
		gsDisplayStringCoreVC(sender, vc, flags, displayStringSvc());

	// --- projectile services (clock/spell/audio/raster seams; rule 5) ---
	const projectileServices = {
		...fxServices,
		time: timeStruct,
		getMilliseconds,
		getGame: () => gameRef.game,
		getGameTime: () => gameRef.game?.gameTime ?? 0,
		// Projectile::Update's core->IsFreezed() gate (Projectile.cpp:1318–1321) — it covers the
		// Update calls outside the timer (:194, :1449, :1650); audit-pause-2026-12-12 PAU-2.
		isFreezed: interfaceIsFreezed,
		// MissileSound/ExplosionSound canonical path (Projectile.cpp:327–332,
		// 1492, 1787): AudioSettings preset + AudioPlayback::Play.
		audio: audioSvc,
		// SecondaryTarget spawns child projectiles by index (Projectile.cpp:1249)
		getProjectileByIndex: (idx) => projectileServer.getProjectileByIndex(idx),
		applySpell: (ref, target, caster, level) => spellCore.applySpell(ref, target, caster, level),
		// Projectile.cpp:514 calls the 3-argument Interface::ApplyEffectQueue: the effects
		// keep their own coordinates (-1,-1 sentinel, Interface.cpp:3689–3693), and the
		// target may be null (SecondaryTarget's self part).
		applyEffectQueue: (queue, target, owner) => applyEffectQueueCore(queue, target, owner),
		setScreenShake: (vec, count) => timer.setScreenShake(vec, count),
		displaymsg: null, // the engine DisplayMessage seam (:222, Projectile.cpp), assigned below
		// Projectile::CreateAnimations (Projectile.cpp:45–70) → gamedata->GetFactoryResource
		getFactoryResource: (ref) => cache.peekBamFactory(ref),
		// GameData::GetPalette (Projectile.cpp:320); getPalette32 is set with the palettes below
		getPalette: (ref) => fxServices.gameData?.getPalette?.(ref) ?? null,
		getPalette32: () => null,
		playSound: (ref, pos, preset, channel) => playSoundRes(ref, { pos, preset, channel }),
		// explosion spread/fragment children + the center VVC — Projectile.cpp:1550,1494
		createDefaultProjectile: (idx) => projectileServer.createDefaultProjectile(idx),
		getScriptedAnimation: (ref, dh) => gameData.getScriptedAnimation(ref, dh),
		// AddTrail's gamedata->GetVEFObject (Projectile.cpp:652)
		getVEFObject: (ref, doublehint) => gameData.getVEFObject(ref, doublehint),
		// (Projectile.cpp:1554's RandomFlip is the RNG global, imported directly by
		// core/Projectile.js:2262 — it needs no seam here.)
	};

	// --- ProjectileServer (ProjectileServer.cpp ctor) over the cached IDS/PRO ---
	const idsAdapter = (t) =>
		t && {
			// Symbol_GetValue (GUIScript.cpp:962–979) → IDSImporter::GetValue's pair
			// (IDSImporter.cpp:39–56): a name answers its value or -1, a value its name or "".
			getValue: (key) =>
				typeof key === "number" ? (t.symbolOf(key) ?? "") : (t.valueOf(key) ?? -1),
			getSize: () => t.pairCount,
			getValueIndex: (i) => t.valueAt(i),
			getStringIndex: (i) => t.symbolAt(i),
		};
	const copyProjectile = (src) => {
		// Projectile copy ctor is = default (Projectile.h:220): the stored prototype
		// is fresh (NEW state, empty effects), so copy the .pro fields + travel data
		// and give the copy its own empty queue/state.
		const pro = new Projectile({ services: projectileServices });
		for (const key of [
			"Speed",
			"SFlags",
			"FiringSound",
			"ArrivalSound",
			"SparkColor",
			"ExtFlags",
			"StrRef",
			"ColorSpeed",
			"Shake",
			"IDSType",
			"IDSValue",
			"IDSType2",
			"IDSValue2",
			"failureSpell",
			"successSpell",
			"BAMRes1",
			"BAMRes2",
			"Seq1",
			"Seq2",
			"LightX",
			"LightY",
			"LightZ",
			"PaletteRes",
			"SmokeSpeed",
			"Aim",
			"SmokeAnimID",
			"psteeFields", // PST:EE 0x54–0x63 (PSTEE-15), a frozen record shared by reference
		]) {
			pro[key] = src[key];
		}
		pro.RGB = src.RGB;
		pro.Gradients = [...src.Gradients];
		pro.SmokeGrad = [...src.SmokeGrad];
		pro.travelData.flags = src.travelData.flags;
		pro.travelData.VVC = src.travelData.VVC;
		pro.travelData.trailBAM = [...src.travelData.trailBAM];
		pro.travelData.trailSpeed = [...src.travelData.trailSpeed];
		if (src.Extension) {
			pro.Extension = Object.assign(new ProjectileExtension(), src.Extension);
			pro.Extension.tileCoord = { x: src.Extension.tileCoord.x, y: src.Extension.tileCoord.y };
		}
		return pro;
	};
	const projectileServer = new ProjectileServer({
		loadSymbol: (name) => idsAdapter(cache.peekIds(name)),
		// the ctor reads areapro immediately — peek the cache (gameData is built below)
		loadTable: (ref) => {
			const t = cache.peekTable(ref);
			return t ? new Table(t, ref) : null;
		},
		// Interface::IsAvailable (Interface.cpp:1289–1292) is PluginMgr::IsAvailable; PRO is the
		// one importer the port wires as a class outside the registry, so it is ORed in here.
		isAvailable: (classId) =>
			classId === SClassID.IE_PRO_CLASS_ID || PluginMgr.Get().isAvailable(classId),
		getResourceStream: (ref) => cache.peekPro(ref),
		makeProjectileMgr: () => new PROImporter(),
		makeProjectile: () => new Projectile({ services: projectileServices }),
		copyProjectile,
	});
	// Interface::ProjectileServer canonical store (GetProjectileServer :1305–1308)
	setProjectileServer(projectileServer);
	// Pre-fetch every PRO the projectile lists name (best-effort; missing ones
	// fall back to CreateDefaultProjectile exactly like upstream).
	const proRefs = new Set();
	for (const name of ["projectl", "gemprjtl"]) {
		const t = cache.peekIds(name);
		for (const { symbol } of t?.entries ?? []) {
			if (symbol && symbol !== "*") proRefs.add(symbol.toUpperCase());
		}
	}
	await cache.prefetchPros([...proRefs]);

	// Interface::LoadPalette<SIZE> (Interface.h:645–669) over the game ini's [resources]
	// Palette16 / Palette32 (both MPALETTE in BG2, Interface.cpp:537–538): one gradient per
	// BMP row, the first SIZE pixels, loaded once. GetPalette16/32 (Interface.h:402–403)
	// fall back to row 0 for an out-of-range index.
	const paletteRows = (resref, size) => {
		let rows = null;
		return (idx) => {
			if (!rows) {
				rows = [];
				const bytes = scheduler.getBytesSync(resref, extToType("bmp"));
				if (bytes) {
					try {
						rows = palettesFromImageRows(decodeBmp({ name: resref, bytes }), size);
					} catch (err) {
						logTo(
							logger,
							LOG_LEVEL.WARNING,
							"Interface",
							`${resref} not decodable: ${err?.message ?? err}`,
						);
					}
				} else {
					logTo(logger, LOG_LEVEL.WARNING, "Interface", `${resref} (Palette${size}) not found`);
				}
				// register into the canonical Interface::palettes16/32/256 store (Interface.h:402–404)
				setPaletteRows(size, rows);
			}
			if (!rows.length) return null;
			// GetPalette16/32/256 (Interface.h:402–404): out-of-range idx falls back to palette 0
			const at = size === 16 ? getPalette16 : size === 32 ? getPalette32 : getPalette256;
			return at(idx);
		};
	};
	// LoadPalette<16/32/256> (Interface.cpp:536–539) on the Palette16/32/256 resrefs that
	// LoadGemRBINI assigned from the game type's gemrb.ini (:1529–1531) — not BG2's names.
	const paletteRef = (key) => String(gameIni.getKeyAsString("resources", key, "") ?? "");
	const palettes16At = paletteRows(paletteRef("Palette12"), 16);
	const palettes256At = paletteRows(paletteRef("Palette256"), 256);
	const palettes32Rows = paletteRows(paletteRef("Palette32"), 32);
	/** GetPalette32 (Interface.h:403): the ColorPal<32> — 32 Colors. */
	const palettes32At = (idx) => palettes32Rows(idx)?.colors.slice(0, 32) ?? null;
	projectileServices.getPalette32 = palettes32At;
	projectileServices.getPalette16 = palettes16At; // SetupPalette → SetupPaperdollColours

	// The EE save layout is one property of the game, not two type tests: `HasEEEffects` is
	// GemRB's own EE flag (GFFlags 13, set by each game's gemrb.ini) and every other EE gate in
	// this function already reads it. `combined` marks an EE save's single combined TOH table --
	// a port-side reading of the EE save format, since upstream's CTlkOverride only knows the
	// TOH/TOT pair (TlkOverride.cpp:23-31); it is not a game-type test there and must not be one
	// here (GFF-4).
	const enhancedEdition = hf(GFFlags.HAS_EE_EFFECTS);

	/**
	 * Port extension: how many 32-colour slots a PST:EE body recolours, from the `clown` and
	 * `color1`…`color7` keys of its own animation INI (NearInfinity:
	 * src/org/infinity/resource/cre/decoder/MonsterPlanescapeDecoder.java setColorLocationsIni).
	 * Its creatures are CRE V1.0, which has no COLORCOUNT; every other game answers null.
	 * One entry per animation id.
	 */
	const colorSlots = new Map();
	const getColorSlots = (animID) => {
		if (!enhancedEdition || !hf(GFFlags.ONE_BYTE_ANIMID)) return null;
		if (!colorSlots.has(animID)) {
			const ref = animID.toString(16).toUpperCase().padStart(4, "0");
			const text = scheduler.getTextSync(ref, extToType("ini"));
			if (!text) logger.message("CharAnimations", `no animation INI ${ref}`);
			const ini = text ? parseIni(text, ref) : null;
			const used = new Set();
			for (let i = 1; ini?.getKeyAsInt("monster_planescape", "clown", 0) && i <= 7; i++) {
				const at = ini.getKeyAsInt("monster_planescape", `color${i}`, 0);
				if (at >= 128 && at < 240) used.add(at & 0xf0);
			}
			colorSlots.set(animID, used.size);
		}
		return colorSlots.get(animID);
	};

	// Actor services for the CRE importer: SetAnimationID needs createCharAnimations
	// (Actor.cpp:347) and InitStatsOnLoad's moverate lookup needs gameData (set below).
	const charAnimationsFactory = createCharAnimationsFactory(cache.peekAvatarRows(), {
		getFactoryResource: (ref) => cache.peekBamFactory(ref),
		getPalette16: (idx) => palettes16At(idx),
		getPalette32: (idx) => palettes32At(idx), // PST COLORCOUNT slots (CharAnimations.cpp)
		getColorSlots,
		getPalette: (ref) => actorServices.gameData?.getPalette?.(ref) ?? null,
		getAnimationFile: (id) =>
			hf(GFFlags.RESDATA_INI) ? null : (actorServices.gameData?.getAnimationFile?.(id) ?? null),
		getMilliseconds,
		hasFeature: hf, // ONE_BYTE_ANIMID mask in the factory floor lookup (CharAnimations.cpp:726–731, w9 A3)
		// CharAnimations.cpp:421–424 — Exists(BAM, IE_BAM_CLASS_ID, true) before a TWENTYTWO
		// avatar keeps its two-handed weapon type. GameData owns GameData::Exists (:1844) and
		// is built after this factory (boot.js:3752), so the seam resolves through the same
		// lazy `actorServices.gameData` the getPalette seam above uses. Without it the port's
		// `!services.exists?.(…)` read `!undefined` and forced `w = 0` for every such avatar
		// (wave-18 W18-S5-01).
		exists: (ref, type, silent) => {
			const gd = actorServices.gameData;
			if (!gd?.exists) {
				Log(
					LogLevel.ERROR,
					"Boot",
					"CharAnimations exists({}, {}): GameData is not attached",
					ref,
					type,
				);
				return false;
			}
			return gd.exists(ref, type, silent);
		},
		// RNG.h:90–93 RandomFlip() / RNG.h:36–60 rand(min,max) — the two draws
		// CharAnimations.cpp:1552, :1980 and :1377 make (PST/VHR head turns and the 0x0100
		// fragment cycle). Both were unsupplied, so `randomFlip?.() ?? 0` and `rand?.(0,8) ?? 0`
		// returned constants (wave-18 W18-S5-02).
		randomFlip: () => RandomFlip(),
		rand: (min, max) => RAND(min, max),
		log: (level, message) =>
			logTo(logger, parseLogLevel(level, LOG_LEVEL.MESSAGE), "CharAnimations", message),
	});
	// Interface flags the scripts and the renderer share (Interface.h:703 DitherSprites = true)
	const coreFlags = { DitherSprites: true };
	// Interface's token dictionary (core->GetTokenDictionary), shared by engine and scripts
	const tokenDictionary = getTokenDictionary();
	/**
	 * GemRB.SetToken (GUIScript.cpp:3910–3923) — the one writer of that dictionary from
	 * the script side. `Py_None` ERASES the entry (:3916–3918); any other value is stored
	 * as its string form (`PyString_AsStringObj`, :3919), which is why a number or bool
	 * keeps its printed shape. Both facade bags (the option bag and the GUI-script bag)
	 * install this same seam, because upstream has exactly one dictionary.
	 */
	const setTokenSeam = (name, value) => {
		const key = String(name);
		if (value === null || value === undefined) tokenDictionary.delete(key);
		else tokenDictionary.set(key, String(value));
	};
	const actorServices = {
		onDebugEvent: emitDebugEvent,
		log: (level, message) =>
			logTo(logger, parseLogLevel(level, LOG_LEVEL.MESSAGE), "Actor", message),
		hasFeature: hf,
		// core->config.UseAsLibrary (InterfaceConfig.js:177) is a bool every reader tests
		// as a value: Inventory's SanitizeCharges early return (Interface.cpp:3264),
		// readItem's IWD gold roll (:3248), Actor's party regrouping (Actor.js:11316),
		// Scriptable's "None" script slot (r2060, one-law sweep).
		useAsLibrary: Boolean(config.UseAsLibrary),
		// Actor.cpp:284 — projectileImmunity.resize(GetHighestProjectileNumber())
		projectileServer,
		// CharAnimations services: GetAnimation loads parts through the BAM factory
		// (CharAnimations.cpp:1059), SetupColors reads core->GetPalette16 and named palettes.
		createCharAnimations: charAnimationsFactory,
		getAnimationMovementRate: createAnimationRateLookup(gameType, scheduler),
		gameData: null,
		game: null, // filled below
		// core->LoadSymbol + GetSymbol (Interface.cpp): the racial kill counter (KILL_<RACE>_CNT,
		// Actor.cpp:5911), death variables, the stat dump. A SymbolMgr view over the IDS table:
		// GetValue(int) is IDSImporter's forward scan, GetValue(string) the symbol's value.
		loadSymbol: (name) => {
			const ids = cache.peekIds(name);
			if (!ids) return -1;
			return {
				getValue: (key) =>
					typeof key === "number" ? (ids.symbolOf(key) ?? "") : (ids.valueOf(key) ?? -1),
			};
		},
		// core->GetTokenDictionary() — DisplayCombatFeedback / damage strings set tokens first
		getTokenDictionary: () => tokenDictionary,
		// CalculateSpeedFromINI (Actor.cpp:5397) / GetNextAnimation (Actor.cpp:6383–6391) — Actor members
		getAvatarsCount: () => charAnimationsFactory.getAvatarsCount(),
		getAvatarStruct: (row) => charAnimationsFactory.getAvatarStruct(row),
		// Opcodes[].Flags — Item.getEffectBlock's EFFECT_PRESET_TARGET override
		// (Item.cpp:76 → EffectQueue.cpp:2335) and the actor-side spell block.
		opcodeFlags: (op) => registry.getOpcodeFlags(op),
		// StoreCountItems (GSUtils.cpp:203–213) — Inventory::CountItems' bag recursion
		// (Inventory.cpp:291–292). Without it PartyHasItem is false for bagged loot.
		storeCountItems: (storeRef, itemRef) =>
			gsStoreCountItems(storeRef, itemRef, gameData, (level, message) =>
				logTo(logger, parseLogLevel(level, LOG_LEVEL.MESSAGE), "Store", message),
			),
		// Inventory.CacheWeaponInfo resolves the equipped item's resource via getItem.
		getItem: (ref) => actorServices.gameData?.getItem(ref, true),
		freeItem: (item, ref, free) => actorServices.gameData?.freeItem(item, ref, free),
		// GameData::GetXPBonus (GameData.cpp:1023–1042) — numeric bonus row index
		// (XP_LOCKPICK=0/XP_DISARM=1/…, Scriptable.h:98–101); lockpick/disarm XP.
		getXPBonus: (bonusType, level) => actorServices.gameData?.getXPBonus?.(bonusType, level) ?? 0,
		// Inventory::FindStealableItem (Inventory.cpp:2122) randomizes its start slot.
		roll: interfaceRoll,
		// Actor.CheckUsability translates class/race/kit stats to usability bits.
		resolveTableValue: (t, s, m, v) => actorServices.gameData?.resolveTableValue(t, s, m, v) ?? 0,
		// Interface.cpp:2818–2855 QuerySlot* canonical in Interface.js — the slottype.2da
		// row → slot/effects mapping (Interface::slotTypes store); SetupFist/ReadInventory/
		// EquipItem consult it.
		querySlot: (idx) => interfaceQuerySlot(idx),
		querySlotEffects: (idx) => interfaceQuerySlotEffects(idx),
		// Interface.cpp:2825/2848 QuerySlotType / QuerySlotFlags — AddSlotItem filters by slot type
		querySlotType: (idx) => interfaceQuerySlotType(idx),
		querySlotFlags: (idx) => interfaceQuerySlotFlags(idx),
		// one EffectQueue per actor, wired to the shared opcode registry
		createFxqueue: () => new EffectQueue(fxServices),
		// spellCast's effect-block factory (Scriptable.cpp:1304–1347)
		makeEffectQueue: () => new EffectQueue(fxServices),
		// Spell.getEffectBlock's queue/application seams (Spell.cpp:295–340) —
		// getProjectile passes the raw actor services, so these live here too.
		makeQueue: () => new EffectQueue(fxServices),
		applyEffectQueue: applyEffectQueueCore,
		resolveEffect: (name) => fxServices.resolveEffect(name),
		// PCStats (favourite spells/weapons, quickslots) — CreateStats ensures it
		// ResetStats cleanup (Actor.cpp:2672–2687): boni reset before effects
		// re-apply each refresh — without it ToHit/AC fx boni accumulate forever.
		resetCleanup: (actor) => {
			actor.spellbook?.clearBonus();
			actor.projectileImmunity.length = 0;
			actor.spellStates.fill(0);
			actor.AC?.ResetAll();
			actor.ToHit?.ResetAll();
			if (actor.PCStats?.States) {
				for (const st of actor.PCStats.States) {
					st.enabled = false;
					st.state = -1; // INVALID_STATE
				}
			}
		},
		// SetCircleSize (Actor.cpp) selection-circle colors + EA ladder (RGBAColor.h:95–106).
		colorMagenta: ColorMagenta,
		colorYellow: ColorYellow,
		colorWhite: ColorWhite,
		colorGreen: ColorGreen,
		colorRed: ColorRed,
		colorCyan: ColorCyan,
		ea: {
			PC: IE.EA_PC,
			FAMILIAR: IE.EA_FAMILIAR,
			ALLY: IE.EA_ALLY,
			CONTROLLED: IE.EA_CONTROLLED,
			CHARMED: IE.EA_CHARMED,
			GOODBUTRED: IE.EA_GOODBUTRED,
			GOODCUTOFF: IE.EA_GOODCUTOFF,
			EVILCUTOFF: IE.EA_EVILCUTOFF,
			EVILBUTGREEN: IE.EA_EVILBUTGREEN,
			CHARMEDPC: IE.EA_CHARMEDPC,
			ENEMY: IE.EA_ENEMY,
		},
		// --- combat round / clock (core->Time) ---
		roundSize: timeStruct.round_size,
		attackRoundSize: timeStruct.attack_round_size,
		defaultTicksPerSec: timeStruct.defaultTicksPerSec,
		turnSec: timeStruct.turn_sec,
		getMilliseconds,
		// --- RefreshEffects seams (Actor.cpp:2743–2898) ---
		hasPlayerClass: (actor) => actor.hasPlayerClass(),
		refreshPCStats: (actor) => actor.refreshPCStats(),
		gameActorByGlobalID: (id) => gameRef.game?.getActorByGlobalID(id) ?? null,
		// --- PerformAttack / hit chain ---
		withinPersonalRange: (a, b, dist) => withinPersonalRange(a, b, dist),
		getProjectileByIndex: (idx) => projectileServer.getProjectileByIndex(idx),
		itemServices: {
			getProjectileByIndex: (idx) => projectileServer.getProjectileByIndex(idx),
			casterLevel: 10, // miscrule ITEM_CASTERLEVEL (read below once gameData exists)
			makeQueue: () => new EffectQueue(fxServices),
			applyEffectQueue: applyEffectQueueCore,
			// `EffectQueue::OverrideTarget` (`Item.cpp:79–82` → `EffectQueue.cpp:2335–2342`) reads the
			// process-wide opcode table, so every caller has it. The equipping (`Inventory.js:1421`)
			// and spell (`Scriptable.js:1370`) paths already pass the seam; the item path did not,
			// which left an `EFFECT_PRESET_TARGET` effect on the user instead of the target
			// (round-52 USE52-3).
			opcodeFlags: (op) => registry.getOpcodeFlags(op),
		},
		// --- feedback (DisplayMessage seams; the FT_* types are Interface.h:245–254, FT in DisplayMessage.js) ---
		hasFeedback: () => true, // the harness wants all combat feedback
		getString,
		prefetchString,
		getHCString: hcString, // HCStrings index → resolved TLK text (strings.2da)
		// VVC visual effects (GameData::GetScriptedAnimation, GameData.cpp:239–257):
		// VVC resource → ScriptedAnimation.loadVVC, else a BAM animation factory.
		getScriptedAnimation: (effect, doublehint) => {
			const key = upper(effect);
			if (!key || key === "NONE") return null;
			const sca = new ScriptedAnimation({
				getFactoryResource: (ref) => cache.peekBamFactory(ref),
				game,
				getMilliseconds,
				// ScriptedAnimation.cpp:365–382 (SetPalette → core->GetPalette16),
				// :515–538 (UpdateSound → GetAudioSettings/GetAudioPlayback) and :310
				// (TranslucentShadows → core->GetDictionary). r1648 W10-FXA-1: all
				// three were absent here and in GameData's own factory, so every VVC
				// was silent and Projectile::AddTrail recoloured from an empty palette.
				getPalette16: (idx) => getPalette16(idx)?.colors ?? [],
				audio: audioSvc,
				getDictionary: () => dictionary,
			});
			const vvcBytes = cache.peekVvc(key);
			let loaded = false;
			if (vvcBytes) {
				loaded = sca.loadVVC(new MemoryStream(key, vvcBytes));
			} else {
				const factory = cache.peekBamFactory(key);
				if (factory) {
					sca.loadAnimationFactory(factory, doublehint ? 2 : 0);
					loaded = true;
				}
			}
			if (!loaded) {
				logger.warning("VVC", "visual effect {} not loaded (VVC/BAM missing)", effect);
				return null;
			}
			sca.ResName = effect;
			return sca;
		},
		// the cast pipeline's spell lookup (Scriptable.svc default returns null)
		getSpell: (ref, silent) => gameData.getSpell(ref, silent),
		// gamedata->FreeSpell (Spellbook.cpp:1054) — the release half Spellbook.addSpellInfo
		// was missing, so the spell cache's refcount only ever rose (wave-18 W18-S4-03).
		freeSpell: (spell, ref, free) => gameData.freeSpell(spell, ref, free),
		displaymsg: null, // the engine DisplayMessage, assigned once it is built below
		hasStringReference: (idx) => hcString(idx) !== "",
		// verbal constants (Verbal enum, Actor.h:421–422) — sound is a no-op seam
		playSound: (ref, pos, preset, channel) => playSoundRes(ref, { pos, preset, channel }),
		// PlayExistenceSounds (Actor.cpp:3914–3915): core->GetAudioDrv()->GetListenerPosition().
		// The range test itself is Core.js's WithinAudibleRange (Actor.js imports it).
		getListenerPosition: () => interfaceGetAudioDrv()?.getListenerPosition?.() ?? { x: 0, y: 0 },
		// PlayExistenceSounds (Actor.cpp:3945): core->strings->GetStringBlock(strref), default
		// flags. Unsupplied, no townsperson ever made an ambient comment (EXIST-SND-1, r2197).
		getStringBlock: (strref) => tlkImporter?.getStringBlock(strref) ?? null,
		// Playback::PlayDirectional(Resource, channel, point, orientation)
		// (Playback.cpp:89–92) — Spell::AddCastingGlow plays the cast sound on
		// SFXChannel::Casting and stores the handle on the caster (Spell.cpp:126–127).
		// The seam was absent, so no spell ever made a casting sound (w9-EFFECTS-1).
		playDirectional: (ref, channel, point, orientation) =>
			audioPlaybackRef?.playDirectional?.(ref, channel, point, orientation) ?? null,
		playDefaultSound: (index, channel = 0) => playDefaultSoundIdx(index, channel),
		displayStringCoreVC: (sender, vc, flags) => displayStringCoreVC(sender, vc, flags),
		displayStringCore: (actor, strref, flags = 0) => displayScriptString(actor, strref, flags),
		// EffectRef seams the combat path resolves by name (Actor.cpp static refs);
		// the registry binds them to opcodes from effects.ids at boot.
		fxDamageRef: { name: "Damage", opcode: -1 },
		fxMeleeRef: { name: "SetMeleeEffect", opcode: -1 },
		fxRangedRef: { name: "SetRangedEffect", opcode: -1 },
		fxPuppetmarkerRef: { name: "PuppetMarker", opcode: -1 },
		fxAttacksPerRoundModifierRef: { name: "AttacksPerRoundModifier", opcode: -1 },
		fxCriticalMissRef: { name: "CriticalMissModifier", opcode: -1 },
		fxEyeSwordRef: { name: "EyeOfTheSword", opcode: -1 },
		fxCureSleepRef: { name: "Cure:Sleep", opcode: -1 },
		fxSmiteEvilRef: { name: "SmiteEvil", opcode: -1 },
		fxCleaveRef: { name: "Cleave", opcode: -1 },
		fxAnimationOverrideDataRef: { name: "AnimationOverrideData", opcode: -1 },
		// Interface.cpp:3677–3687 ApplyEffect — a one-effect queue through the
		// immunity/bounce gauntlet (Die's cure effects ride this).
		applyEffect: (fx, actor, caster) => {
			if (!fx) return 0;
			const q = new EffectQueue(fxServices);
			q.addEffect(fx);
			return applyEffectQueueCore(q, actor, caster);
		},
	};
	// Actor.cpp:284–285 sizes projectile immunity from the core's ProjectileServer.
	actorServices.projectileServer = projectileServer;
	// GetSmokeAnim (Projectile.cpp:199–206) reads the same CharAnimations statics
	projectileServices.getAvatarsCount = actorServices.getAvatarsCount;
	projectileServices.getAvatarStruct = actorServices.getAvatarStruct;
	// core->GetDisplayMessage() (Projectile.cpp:222) — assigned once the message object exists.
	projectileServices.displaymsg = null;
	const gameData = new GameData(
		createGameDataServices(cache, {
			hasFeature: hf,
			// Store trigger text needs the TLK and the script runtime; both belong to this
			// function, so the factory gets a thunk (GameData services have no runtime).
			storeTriggerServices: () => ({
				getString: (strref, flags) => getString(strref, flags),
				getCondition: (text) => getCondition(text, script.runtime),
				evaluateCondition: (condition, shopper) =>
					script.runtime.evaluateCondition(condition, shopper),
			}),
			actorServices,
			logger,
			getMilliseconds,
			config,
			// GameData::ResolveRandomItem's early `return true` (Interface.cpp:3407).
			useAsLibrary: Boolean(config.UseAsLibrary),
			// core->LoadSymbol / GetSymbol (Interface.cpp:2042–2067) — ITMImporter's zzweaps
			// resolves its non-numeric rows through RACE.IDS (ITMImporter.cpp:43–58).
			loadSymbol: (name) => idsAdapter(cache.peekIds(name)),
		}),
	);
	// The opcode registry already exists (built above, before Game), so the lazy Item
	// EffectRef accessor (createGameDataServices) can now resolve through it — the IWD1
	// `ZZ*` weapon bonuses (r1690 W10-PLG-13b).
	gameData.services.setEffectRefResolver((effectRef) => registry.resolveEffect(effectRef));
	// `dispose()` runs from the next boot, where this GameData is unreachable (CACHE-27-F2).
	cache.attachGameData(gameData);
	const characterDefaults = new CoreSettings();
	const characterConfig = {
		...config,
		GamePath: config.GamePath ?? "",
		GameCharactersPath: config.GameCharactersPath ?? "characters",
		GameProfile: config.GameProfile ?? "gemrb",
		GameLanguagePath: config.GameLanguagePath ?? characterDefaults.GameLanguagePath,
		GameSoundsPath: config.GameSoundsPath ?? characterDefaults.GameSoundsPath,
		GamePortraitsPath: config.GamePortraitsPath ?? characterDefaults.GamePortraitsPath,
		GameScriptsPath: config.GameScriptsPath ?? characterDefaults.GameScriptsPath,
	};
	gameData.services.config = characterConfig;
	gameData.services.userProfilePath = userProfilePath;
	gameData.services.loadCharacter = (path, slot) => {
		const stream = FileStream.openFile(path);
		if (!stream) {
			Log(LogLevel.ERROR, "CREImporter", "Could not open character {}", path);
			return null;
		}
		try {
			return importCharacter(
				{ name: path, bytes: stream.read(stream.size) },
				actorServices,
				slot,
				textEncodingLabel(),
			);
		} catch (error) {
			Log(LogLevel.ERROR, "CREImporter", "Could not read character {}: {}", path, error.message);
			return null;
		} finally {
			stream.close();
		}
	};
	actorServices.gameData = gameData;
	// SpellTables::Get() (Spell.cpp:28–68) — the `splfocus` save-bonus matrix, the PST state-flags
	// latch and the `spldurat` row lookup, built once from the loaded tables. `Spell.getEffectBlock`
	// reads all three off the *services bag* it is handed, and those bags are `fxServices` (the
	// projectile/opcode callers, which spread it) and `actorServices` (the cfb path in
	// `Scriptable::CastSpell`, which spreads `this.services`). Neither carried `spellfocus`/`spldurat`
	// and the actor bag had no `pstflags`, so PST's only duration/onset override and IWD2's
	// spell-school save bonus were unreachable (wave-17 S4-02).
	const spellTables = buildSpellTables({
		gameData,
		hasFeature: hf,
		resolveEffect: (name) => registry.resolveEffect(name), // EffectQueue::ResolveEffect
		translateStat: (raw) => translateStat(raw, { loadSymbol: (n) => idsAdapter(cache.peekIds(n)) }),
	});
	const spellTableSeams = Object.freeze({
		pstflags: spellTables.pstflags,
		roundSec: fxServices.roundSec,
		spellfocus: spellTables.spellfocus,
		spldurat: spellTables.spldurat,
	});
	Object.assign(fxServices, spellTableSeams);
	Object.assign(actorServices, spellTableSeams);
	// GameData.getAnimationFPS delegates to the canonical Interface law (Interface.cpp:4242–4255);
	// GameData cannot import Interface.js (lesson r1148 TDZ), so boot injects it.
	gameData.getAnimationFPSImpl = (anim) => interfaceGetAnimationFPS(gameData, anim);
	cache.setBamFactoryResolver((ref) =>
		gameData.getFactoryResource(ref, SClassID.IE_BAM_CLASS_ID, true),
	);
	gameData.getListFrom2DAImpl = (ref) => interfaceGetListFrom2DA(gameData, ref); // Interface.cpp:4141–4148 canonical (lists cache on Interface)
	// Interface::LoadEncoding (Interface.cpp:1612–1667) — the canonical TLKEncoding
	// struct; EEs short-circuit to UTF-8, classic games read config.Encoding (INI).
	// Interface.cpp:493 — LoadEncoding itself is silent on a missing stream; the ERROR
	// belongs to the caller, and only when a non-default encoding was requested
	const encodingOk = loadEncoding({
		config: { GameType: gameType, Encoding: config.Encoding ?? "default" },
		gamedata: gameData,
	});
	if (!encodingOk && (config.Encoding ?? "default") !== "default")
		logTo(logger, LOG_LEVEL.ERROR, "Core", "Cannot load encoding from {}.", config.Encoding);
	// Interface::InitAudio's channel-table step (Interface.cpp:1137–1141): boot's
	// audio setup happens before GameData exists, so the sndchann read runs here
	// (deviation recorded r1185 — same law, later tick).
	initAudioSoundChannels({
		loadTable: (ref) => gameData.loadTable(ref, true),
		audioSettings,
	});
	audioSettings.setScreenSize(engineScreenSize()); // :1143
	// Interface setup ReadResRefTable("defsound") (Interface.cpp:543–545): upstream
	// throws; boot logs the failure loudly instead (headless harness tolerance —
	// recorded deviation r1186).
	if (!gameData.readResRefTable("defsound", gameData.defaultSounds))
		logTo(logger, LOG_LEVEL.WARNING, "Core", "Cannot find defsound.2da."); // :544
	// AudioPlayback (Interface.cpp:1149; Playback.cpp:57–59) over the defsound
	// list (Interface.cpp:543 ReadResRefTable). The resource seam returns the SoundMgr
	// reader (ACM/OGG/WAV) that the driver's LoadSound decodes synchronously.
	const loadSoundResource = (ref) => {
		const key = upper(ref);
		if (!key) return null; // "" is a table's way to ask for silence; GetBuffer names it at DEBUG
		// AudioPlayback::GetBuffer → GetResourceHolder<SoundMgr> (Playback.cpp:188–209) is where
		// upstream reports a missing sound; readSoundBytesSync logs it with every name tried
		// (rule 12) — without it the failure sounded exactly like "played nothing".
		const bytes = readSoundBytesSync(scheduler, key, logger);
		if (!bytes) return null;
		return createSoundMgr(bytes, key); // GetResourceHolder<SoundMgr> (Playback.cpp:195)
	};
	audioPlaybackRef = new AudioPlayback(gameData.defaultSounds, {
		loadSoundResource,
		// Playback.cpp:118 core->GetGame()->CurrentArea — DI seam (rule 14).
		// Game.currentArea is the area name string (Game.js:152,356).
		currentAreaName: () => gameRef.game?.currentArea ?? "",
	});
	setAudioPlayback(audioPlaybackRef);
	// SpatialMonitor (Interface.cpp:1150): occlusion tracking for spatial sounds;
	// callers are Map.cpp:3073/:3113 and GameControl.cpp:1824 (seams below).
	setAudioSpatialMonitor(new SpatialMonitor({ game: () => gameRef.game }));
	// AmbientMgr (Interface.cpp:1145 store): the ARE main-ambient list plays on
	// the schedule; the threaded Play loop runs as tick() per boot frame (deviation r1188).
	const ambientMgr = new AmbientMgr({
		game: () => gameRef.game,
		loadSoundResource,
		currentAreaName: () => gameRef.game?.currentArea ?? "",
	});
	setAmbientManager(ambientMgr);
	// Interface.cpp:1111–1120 — "Loading music list...": songlist.2da col 1 for
	// HAS_SONGLIST games, else the override music table col 0. It is pure table data
	// (Interface::ReadMusicTable), so it is read even when no audio driver exists —
	// getMusicPlaylist/DisableMusicPlaylist (Interface.cpp:988–999) and therefore
	// StartSong and Map::PlayAreaSong read it. Inside `if (audioBackend)` the list
	// stayed empty in a headless boot and every song index resolved to "*" (IsStar).
	// Interface::InitAudio's music-list step (:1115–1123) — the same law, same table.
	initAudioMusicList({
		config,
		hasFeature: hf,
		loadTable: (ref) => gameData.loadTable(ref, true),
	});
	// MusicLoop + MUSImporter (Interface.cpp:1110 holder, :1148–1149 loop store).
	// Upstream's MusicLoop thread runs as tick() per boot frame (deviation r1190);
	// playlist files and sound decode are platform seams (rule 14).
	if (audioBackend) {
		const musicLoop = new MusicLoop();
		setMusicLoop(musicLoop);
		/** The music of an expansion comes before the game's own (ADDON-1). */
		const musicPath = (name) => {
			const folder = addOnFolders("").find((one) =>
				filesystem.existsSync?.(`${one}/music/${name}`),
			);
			return `${folder ? `${folder}/` : ""}music/${name}`;
		};
		initAudioMusicManager({
			makeMusicMgr: () =>
				new MUSImporter({
					gamePath: config.GamePath ?? "",
					services: {
						musicLoop,
						audioDriverName: config.AudioDriverName ?? "openal",
						openPlaylist: (name) => {
							const path = musicPath(name);
							try {
								const file = filesystem.openSync(path);
								const bytes = file.readSync(0, file.size);
								// r1626 MP-D7: DataStream::ReadLine breaks on \n, \r\n AND a lone
								// \r (DataStream.cpp:120–139) — split on all three.
								const lines = new TextDecoder("latin1").decode(bytes).split(/\r\n|\r|\n/);
								let i = 0;
								return {
									readLine: () => (i < lines.length ? lines[i++] : null),
								};
							} catch (err) {
								logTo(
									logger,
									LOG_LEVEL.ERROR,
									"MUSImporter",
									`open playlist ${path}: ${err?.message ?? err}`,
								); // rule 12
								return null;
							}
						},
						getSound: (fName) => {
							// music/<plName>/<file> through the SoundMgr resource types
							// (GetResourceHolder<SoundMgr>, MUSImporter.cpp:265): ACMReader
							// registers acm+wav, OGGReader ogg (ACMReader.cpp:132–133,
							// OGGReader.cpp:163). BG2 music is .acm; BG2:EE's .acm files hold Ogg
							// bytes, which the OGGReader (also registered for acm) reads.
							for (const ext of MUSIC_SOUND_EXTS) {
								const p = musicPath(`${fName}.${ext}`);
								if (!filesystem.existsSync?.(p)) continue;
								const bytes = readMusicBytes(filesystem, logger, p);
								if (!bytes) continue;
								// A failed import is logged by createSoundMgr; MUSImporter then
								// stops like upstream's failed GetResourceHolder (MUSImporter.cpp:265–270).
								return createSoundMgr(bytes, p);
							}
							logTo(logger, LOG_LEVEL.WARNING, "MUSImporter", `music file not found: ${fName}`); // rule 12
							return null;
						},
					},
				}),
		});
	} else {
		// M5 (r1625, rule 12): without a host audio service the Map/Game audio call
		// sites (playAreaSong, updateSoundEffects, ambients) must not fail silently
		// per call — install no-op proxies that log once and stay exercised.
		let audioSeamWarned = false;
		const warnNoAudio = () => {
			// DEBUG, not WARNING: the boot-time "No Audio Driver Available" WARNING
			// above is the loud line (in known-issues.md); per-call repeats would
			// spam every area load.
			if (!audioSeamWarned) {
				audioSeamWarned = true;
				logTo(
					logger,
					LOG_LEVEL.DEBUG,
					"Core",
					"No audio driver: music/ambient/sound-effect seams are no-ops (headless harness).",
				);
			}
		};
		setMusicMgr({
			// r1626 MP-D4: complete the MusicMgr.h:14–33 interface so hardEndPL
			// (GUIScript.cpp:3863–3868) doesn't throw TypeError in no-audio boots.
			end: warnNoAudio,
			hardEnd: warnNoAudio,
			start: warnNoAudio,
			init: () => {
				warnNoAudio();
				return true;
			},
			switchPlayList: () => {
				warnNoAudio();
				// 0 = success, exactly like an absent musicMgr (ret falsy) — returning
				// an error would make Map::PlayAreaSong call disableMusicPlaylist and
				// mutate game state that lands in saves (save-pipeline-real pin).
				return 0;
			},
			isCurrentPlayList: () => false,
			isPlaying: () => false,
			playNext: warnNoAudio,
			openPlaylist: () => {
				warnNoAudio();
				return false;
			},
		});
		setAmbientManager({
			reset: warnNoAudio,
			setAmbients: warnNoAudio,
			removeAmbients: warnNoAudio,
			updateVolume: warnNoAudio,
			tick: () => {},
		});
	}
	// core->ResolveRandomItem for Inventory's CreateItemCore calls (AddSlotItemRes, gold drops)
	actorServices.resolveRandomItem = (itm) => gameData.resolveRandomItem(itm);
	fxServices.gameData = gameData;
	// Interface init: "Initializing random treasure..." (Interface.cpp:611–615). Never ran, so
	// RtRows stayed empty and ResolveRandomItem passed every placeholder through unresolved
	if (!gameData.readRandomItems())
		logTo(logger, LOG_LEVEL.WARNING, "Core", "Failed to initialize random treasure.");
	// Interface::LoadFonts (Interface.cpp:1248–1288), called from MainInit at :549 —
	// after palettes and the defsound table, before PreloadColors (:551). fonts.2da
	// maps CHU font ResRefs (RESREF) to FontManager resources (FONT_NAME).
	await loadGameFonts({
		loadTable: (name) => gameData.loadTable(name),
		loadBam: cache.peekBamFont,
		getTtfBytes: (name) => scheduler.getBytesSync(name, extToType("ttf")),
		video,
		zeroSpace: getTLKEncoding().zerospace,
		logger,
		extraFonts: isAnyEE({ gameType }) ? MESSAGE_LOG_FONTS : [],
		faceSizes: isBG2EE({ gameType }) || isBGEE({ gameType }) ? EE_FACE_SIZES : {},
		outlines: isIWD2({ gameType }),
		western: /1252|8859-1$/.test(getTLKEncoding().encoding),
	});
	// GameData::PreloadColors + the DisplayMessage colour lookup (DisplayMessage.cpp:131,
	// 248–251): outline and GUI colours come from colors.2da.
	gameData.preloadColors();
	// Interface::GetControl<T> (core/GUI/GUIScriptInterface.h:134–137) is a
	// dynamic_cast off the scripting alias, so a view of another class is null.
	const asControl = (group, id, Class) => {
		const view = getScriptingView(group, id);
		return view instanceof Class ? view : null;
	};
	const displaymsg = new DisplayMessage({
		loadTable: (name, silent) => gameData.loadTable(name, silent),
		getColor: (name) => gameData.getColor(name),
		// core->GetDictionary().Get("EnableRollFeedback", …) — DisplayMessage.cpp:32–35.
		// The value form (name, default), the same shape the GameControl bag uses; the bag
		// carried no reader, so `EnableRollFeedback()` was a constant 0 and IWD2 Cleave's
		// forced roll line could never print (wave 19 W19-S3-02).
		// `getDictionary()` is Interface::GetDictionary (Interface.cpp:2015–2018; boot's own
		// `dictionary` bag is the same store), called directly so an early boot call cannot hit
		// the binding's TDZ.
		getDictionary: (name, def = 0) => getDictionary().get(name) ?? def,
		// DisplayMsgCentered's core->GetGameControl()->SetDisplayText (DisplayMessage.cpp:396),
		// through Interface's canonical store: displaymsg is built before the GameControl (PAU-6).
		setDisplayText: (idx, time) => {
			const gc = interfaceGetGameControl();
			if (gc) gc.setDisplayText(idx, time);
			else logger.warning("DisplayMessage", "SetDisplayText: no GameControl yet ({})", idx);
		},
		// the message-window sinks (DisplayMessage.cpp:133–221). Without them every engine-side
		// displaymsg call (roll strings, constant strings, rest messages) went nowhere.
		getString: (strref, flags) => getString(strref, flags),
		displayMessage: (text, color, target) => emitString(text, target ?? null, { color }),
		// Interface::GetMessageLabel (Interface.cpp:3029–3032) and GetMessageTextArea
		// (:3034–3036) are `GetControl<Label|TextArea>("MsgSys", id)` — a dynamic_cast,
		// so a control of the other class resolves to null. DisplayString's routing
		// (DisplayMessage.cpp:207–231) needs both.
		getMessageLabel: () => asControl("MsgSys", 1, Label),
		getMessageTextArea: (which = 0) => asControl("MsgSys", which, TextArea),
		// DisplayMarkupString (DisplayMessage.cpp:139–144) appends into the MsgSys
		// TextArea (Interface::GetMessageTextArea, Interface.cpp:3034–3036); only when
		// no message area exists yet (boot narration) does the host seam project it.
		displayMarkup: (text) => {
			const ta = getScriptingView("MsgSys", 0);
			if (ta?.appendText) ta.appendText(text);
			else emitString(text, null);
		},
		getPalette16: (idx) => palettes16At(idx)?.colors ?? null,
		// Interface::HasFeedback (Interface.cpp:3045–3048) gates DisplayMsgCentered and
		// DisplayConstantStringName; without it every refusal (CanSave's "can't save"
		// reasons, SaveGameIterator.cpp:453–550) vanished. Early all-pass until the
		// canonical FeedbackLevel store is wired below (Actor.cpp:1577–1578).
		hasFeedback: () => true,
		// core->HasFeature (Interface.h:391; core-> is Interface) — both on-screen-text limbs gate on
		// GFFlags::ONSCREEN_TEXT (DisplayMessage.cpp:378,395), and the only game whose
		// gemrb.ini sets it is PST (unhardcoded/pst/gemrb.ini:136). The bag carried no
		// reader, so the centred banner (SetDisplayText, wired above) and the floating
		// object text could never run: every "lost an item"/"inventory full"/"door
		// locked" line went to the log instead (MWD-3).
		hasFeature: (flag) => interfaceHasFeature(flag),
	});
	// the engine's displaymsg (DisplayMessage.cpp) for Actor-side feedback, replacing the
	// three-method facade (getStringReference/DisplayConstantStringValue/… were missing)
	actorServices.displaymsg = displaymsg;
	projectileServices.displaymsg = displaymsg;
	// Interface.cpp:554 — the global displaymsg; canonical store for OverHeadMsg::Draw (:142–151)
	setDisplayMessage(displaymsg);
	// OverHeadMsg::Draw (OverHeadText.cpp:140–194) seams: the video driver,
	// core->GetTextFont (Interface.cpp:1679–1682) and core->GetGameControl (:170).
	actorServices.video = () => video;
	// Port addition (owner request 2026-12-23): the host may name another of the game's fonts for text
	// over heads. The Enhanced Editions ship Tahoma as FLOATTXT; NORMAL is the message window's font.
	const overheadFont = () =>
		(config.OverheadFont && enhancedEdition && getFont(config.OverheadFont)) || getTextFont();
	actorServices.getTextFont = overheadFont;
	actorServices.getGameControl = () => coreGameControl;
	// GameData::ModifyColor (:573) names the color via displaymsg->GetColorName (:575, GameData.cpp)
	gameData.services.getColorName = (idx) => displaymsg.getColorName(idx);
	// Interface.cpp:3646–3672: actor spells, projectile spells and scripted casts
	// use one implementation with the core's resource, queue and projectile services.
	const spellCore = createSpellCore(gameData, fxServices);
	actorServices.applySpell = spellCore.applySpell;
	setSpellCore(spellCore);
	// Load the HCStrings → TLK strref map now that gameData exists (strings.2da).
	strRefs.loadTable("strings", (name) => gameData.loadTable(name, true));
	// ReadDamageTypeTable (Interface.cpp:938–956) into the Actor damage services —
	// the svc() default `damageInfo: () => null` made HandleDamageTypeMods skip every
	// dmginfo row and DisplayCombatFeedback print "unknown" (r1332 wiring fix).
	const damageInfoMap = gameData.readDamageTypeTable();
	for (const info of damageInfoMap.values()) {
		// :944 — column 0 is an HCStrings ordinal; resolve it via strings.2da
		info.strref = displaymsg.getStringReference(info.strref);
	}
	// One seam, one shape (r1702 S1): upstream keeps a single
	// `std::multimap<ieDword, DamageInfoStruct> damageInfo` (Interface.h) read by *both*
	// HandleDamageTypeMods/DisplayCombatFeedback and Item::GetDamageOpcodesDetails
	// (Item.cpp:254–289). The port used to inject two aliases of the same table — the
	// `Map` under `damageInfo()` and a plain object under `damageInfoMap` — and Item
	// calls `.get()` on it, so any weapon with an fx_damage feature threw a TypeError on
	// the record-sheet path. The Map is the multimap analogue; there is no second alias.
	actorServices.damageInfo = () => damageInfoMap;
	// Prefetch the resolved HCStrings strrefs so the sync getString seam resolves the
	// combat labels (raw HCStrings indices are not TLK strrefs; strings.2da maps them).
	await Promise.all(
		Array.from({ length: HCStrings.count }, (_, i) => strRefs.get(i))
			.filter((r) => Number.isInteger(r) && r >= 0 && r !== 0xffffffff)
			.map((r) =>
				prefetchString(r).catch((err) =>
					logTo(logger, LOG_LEVEL.DEBUG, "Core", `HCStrings prefetch ${r}: ${err?.message ?? err}`),
				),
			),
	);
	actorServices.itemServices.casterLevel = gameData.getMiscRule("ITEM_CASTERLEVEL") || 10;
	// The scalar half of LoadGemRBINI (Interface.cpp:1534–1608): FistStat, StepTime (the
	// DoStep denominator, Movable.cpp:484), GroundCircleBAM*, TextScreenSpeed, the PST voodoo
	// range, MaxFXOpcode and the MinWidth/MinHeight floor — from the game type's gemrb.ini.
	loadGemRBINIScalars(gameIni, { gameData, features, config });
	// Port addition (rule 12): upstream builds the display from config.Width/Height
	// (Interface.cpp:458–466), so the two can never differ there. Here the host's driver
	// owns the display size, so a config that disagrees would make every script reading
	// GetSystemVariable(SV_WIDTH/SV_HEIGHT) lay out for the wrong screen (GUIOPTExtra.py:95's
	// full-screen window shrank to 640×480 on a 1024×768 display) — say so.
	{
		const shown = getVideoDriver()?.screenSize;
		if (shown && (shown.w !== config.Width || shown.h !== config.Height)) {
			logTo(
				logger,
				LOG_LEVEL.WARNING,
				"Core",
				`config Width/Height ${config.Width}x${config.Height} differ from the ${shown.w}x${shown.h} display; SV_WIDTH/SV_HEIGHT will not match the screen`,
			);
		}
	}

	// --- class system (InitActorTables, Actor.cpp:1980–2063) + derived-stat services ---
	const classTables = initActorTables(gameData);
	// InitActorTables' static tables the Actor services read (r1332 wiring fixes):
	// mdfeats.2da column 0 per ModalFeat (Actor.cpp:1870–1876) drives ApplyExtraSettings
	const mdfeats = gameData.loadTable("mdfeats", true);
	actorServices.featSpells = mdfeats
		? Array.from({ length: ModalFeat.count }, (_, i) => mdfeats.queryField(i, 0))
		: [];
	// mdfeats.2da is IWD2-only; BG2 ships without it and upstream loads it silently —
	// only warn where the table is expected (rule-12 marked port addition)
	if (!mdfeats && hf(GFFlags.RULES_3ED))
		logTo(
			logger,
			LOG_LEVEL.WARNING,
			"Boot",
			"mdfeats.2da missing on an IWD2 game: modal feat spells inert",
		);
	// racetext ID/FAVORED_CLASS → favoredMap and ID → row name → raceID2Name
	// (Actor.cpp:2278–2289), skipped for PST (:2279)
	if (!hf(GFFlags.PST_STATE_FLAGS)) {
		const racetext = gameData.loadTable("racetext", true);
		const favoredMap = {};
		if (racetext) {
			for (let i = 0; i < racetext.getRowCount(); i++) {
				const raceName = racetext.getRowName(i);
				const raceID = racetext.queryFieldSigned(raceName, "ID");
				favoredMap[raceID] = racetext.queryFieldSigned(raceName, "FAVORED_CLASS");
				raceID2Name[raceID] = raceName; // Actor.cpp:2288
			}
		}
		actorServices.favoredMap = favoredMap;
	}
	// featreq.2da MULTIPLE/MAX_LEVEL → the featStats/featMax statics (Actor.cpp:1877–1894):
	// col 0 is a stat name via TranslateStat, col 1 the max; boolean feats get max 1
	// when a stat is set (Actor.cpp:1889–1890)
	const featreq = gameData.loadTable("featreq", true);
	if (featreq) {
		for (let i = 0; i < Feat.count; i++) {
			const stat = translateStat(featreq.queryField(i, 0), {
				loadSymbol: (n) => idsAdapter(cache.peekIds(n)),
			});
			if (stat >= MAX_STATS) {
				// Actor.cpp:1886 — upstream logs the translated stat index, not the raw field
				logTo(logger, LOG_LEVEL.WARNING, "Actor", "Invalid stat value ({}) in featreq.2da", stat);
			}
			let max = featreq.queryFieldUnsigned(i, 1) ?? 0;
			if (stat && max < 1) max = 1;
			featStats[i] = stat & 0xff; // ieByte (Actor.cpp:78)
			featMax[i] = max;
		}
	}
	// csound.2da col 0 → the csound static (Actor.cpp:1820–1836), bg1/bg2 only:
	// '*' = no sound, '!' prefix takes the second char, else the first
	if (!hf(GFFlags.SOUNDFOLDERS)) {
		const csoundTab = gameData.loadTable("csound", true);
		if (csoundTab) {
			for (let i = 0; i < Verbal.count; i++) {
				const suffix = String(csoundTab.queryField(i, 0) ?? "");
				if (!suffix || suffix[0] === "*") continue;
				csound[i] = suffix[0] === "!" ? suffix[1] : suffix[0];
			}
		}
	}
	// vcremap.2da → the VCMap static (Actor.cpp:2153–2169); identity mapping stays otherwise
	const vcremap = gameData.loadTable("vcremap", true);
	if (vcremap) {
		for (let i = 0; i < vcremap.getRowCount(); i++) {
			const row = vcremap.queryFieldSigned(i, 0);
			if (row < 0 || row >= Verbal.count) continue;
			const value = vcremap.queryFieldUnsigned(i, 1);
			if (value >= Verbal.count) continue;
			vcMap[row] = value;
		}
	}
	// skillsta.2da → the skillstats/stat2skill statics (Actor.cpp:2171–2193): cols 0–1 are
	// stat names via TranslateStat, stat2skill[stat] = row at j == 0, the rest are signed ints
	const skillsta = gameData.loadTable("skillsta", true);
	if (skillsta) {
		skillStatsTable.length = 0;
		for (const k of Object.keys(stat2SkillMap)) delete stat2SkillMap[k];
		const rowcount = skillsta.getRowCount();
		const colcount = skillsta.getColumnCount();
		for (let i = 0; i < rowcount; i++) {
			const row = [];
			for (let j = 0; j < colcount; j++) {
				let val;
				if (j < 2) {
					val = translateStat(skillsta.queryField(i, j), {
						loadSymbol: (n) => idsAdapter(cache.peekIds(n)),
					});
					if (j === 0) stat2SkillMap[val] = i;
				} else {
					val = skillsta.queryFieldSigned(i, j);
				}
				row.push(val);
			}
			skillStatsTable[i] = row;
		}
	}
	// avprefix.2da → the derived-animation-id statics (Actor.cpp:2250–2273): avBase/avStance
	// and the per-row sub-tables whose TranslateStat'd column feeds UpdateAnimationID
	// (:11589–11619). Without this pass the chain was dead (wave-14 S1-01).
	applyAvatarTables(
		gameData.loadTable("avprefix", true),
		(ref) => gameData.loadTable(ref, true),
		(raw) => translateStat(raw, { loadSymbol: (n) => idsAdapter(cache.peekIds(n)) }),
	);
	// damage.2da MAIN/SPARKS/GRADIENT/BLEND → the damage animation statics (Actor.cpp:1788–1806), and the
	// table of the Enhanced Edition (DMGTYPES-1)
	applyDamageTable(gameData.loadTable("damage"), gameData.loadTable("dmgtypes", true));
	// InitActorTables clamp mutation (Actor.cpp:1775–1784): ability max from the
	// MaximumAbility config, AC cap 20 (ReverseToHit) / 199 (iwd2)
	applyMaximumValues({
		maximumAbility: getMaximumAbility(),
		reverseToHit: hf(GFFlags.REVERSE_TOHIT),
	});
	// IWD2 (LEVELSLOT_PER_CLASS) classes.2da TOHIT tables → BABClassMap/IWD2HitTable
	// (Actor.cpp:1908–1963), feeding SetLevelBAB (Actor.cpp:6757–6768)
	if (hf(GFFlags.LEVELSLOT_PER_CLASS)) {
		const classesTab = gameData.loadTable("classes", true);
		if (classesTab) {
			for (let i = 0; i < classesTab.getRowCount(); i++) {
				const classname = classesTab.getRowName(i);
				const classis = isClassFromName(classname, classNamesFor(true)); // Actor.cpp:1564–1571, :1665–1668
				const tohit = classesTab.queryField(classname, "TOHIT");
				if (classis < 0 || !tohit || isStar(tohit)) continue;
				babClassMap[classis] = tohit;
				if (iwd2HitTable.has(tohit)) continue;
				const tht = gameData.loadTable(tohit, true);
				if (!tht) {
					// upstream error()s (Actor.cpp:1953–1955)
					logTo(logger, LOG_LEVEL.ERROR, "Actor", "TOHIT table for {} does not exist!", classname);
					continue;
				}
				const btv = [];
				for (let row = 0; row < tht.getRowCount(); row++) {
					btv.push({
						level: Number.parseInt(tht.getRowName(row), 10),
						bab: tht.queryFieldSigned(row, 0),
						apr: tht.queryFieldSigned(row, 1),
					});
				}
				iwd2HitTable.set(tohit, btv);
			}
		}
	}
	// Interface::InitAudio's resdata/sounds step (Interface.cpp:1128–1138) through its law:
	// resdata.ini (PST) or sounds.ini (IWD family) → GetResDataINI, consumed by PlayHitSound (Actor.cpp:4828) /
	// GetVerbalConstantSound (Actor.cpp:9111–9153). Upstream keeps a DataFileMgr* in the
	// Interface; the port's mapping is a small holder whose `data` is the parsed INI (the parse
	// itself is the JS stand-in for the C++ INI plugin).
	const iniResdataFile = {
		data: null,
		open(stream) {
			if (!stream?.text) return false;
			this.data = parseIni(stream.text);
			// Interface::GetResDataINI (Interface.h:475–478)
			actorServices.getResDataINI = () => this.data;
			return true;
		},
	};
	initAudioResdata({
		hasFeature: hf,
		getResourceStream: (ref) => {
			const text = scheduler.getTextSync(`${ref}.ini`, extToType("ini"));
			return text ? { text } : null;
		},
		makeIniDataFile: () => iniResdataFile,
	});
	// InitActorTables splstate sizing (Actor.cpp:2293–2305): the spell-state bitfield
	// capacity follows splstate.ids' highest value — IWD/IWD2/BG:EE ship the symbol
	// (BG2:EE's highest splstate value is 255, cynicism_equipped → 8 words); iwd1's practically empty ids keeps
	// the forced minimum of 6 (Actor.cpp:112). CFGCache is the one global Actor reads
	// at construction (Actor.cpp:286).
	const splIds = cache.peekIds("splstate");
	if (splIds) {
		const numstates = splIds.highestValue;
		if (numstates > 0) CFGCache.spellStatesSize = Math.max(6, (numstates >> 5) + 1);
	} else {
		CFGCache.spellStatesSize = 6;
	}
	actorServices.classcount = classTables.classcount;
	actorServices.numWeaponSlots = classTables.numWeaponSlots;
	// ReadModalStates (Actor.cpp:1637–1655) and lvlmodwm.2da (:2137–2151)
	// qslots.2da/qslot2.2da action bar rows (Actor.cpp:1840–1867)
	// InitActorTables runs "only once, when the first actor is loaded" (Actor.cpp:271–276), so after
	// iwd2/Start.py has set the three default buttons. Read here at once, the class rows kept the
	// built-in ones, and IWD2's bar had no off-hand button (QSLOTLAZY-1).
	let buttonRows = null;
	for (const name of ["guiBTDefaults", "otherGUIButtons"])
		Object.defineProperty(actorServices, name, {
			configurable: true,
			enumerable: true,
			get: () => {
				buttonRows ??= loadActionButtonTables(gameData, classTables.classcount);
				return buttonRows[name];
			},
		});
	actorServices.modalStates = readModalStates(gameData);
	actorServices.wmLevelMods = loadWMLevelMods(gameData);
	actorServices.xpCap = classTables.xpCap; // AddExperience's xpcap.2da cap (Actor.cpp:1897–1939)
	// LUCommon.CanLevelUp's three game arms (LUCommon.py:83–84 demo, :105–113 IWD2, :118–130
	// PST) ask GameCheck, which core/ must not import (rule 14) — so the seams inject it, exactly
	// as `prepareLevelUpActor` receives `isAnyEE`. IWD2's threshold also needs the actor's own ECL
	// (iwd2/GUIREC.py:215–234), which is why this is per actor and not a constant (LVL34-4, r2128).
	const levelUpCheckOpts = (pc) => {
		const probe = { gameType };
		const opts = { isDemo: isGemRBDemo(probe), isPST: isPST(probe) };
		if (isIWD2(probe)) {
			opts.isIWD2 = true;
			opts.ecl = GUIRECIwd2Gui.getECL(guiScriptSvc(), pc);
			opts.nextLevelExp = (levelSum, adjustment) =>
				GUIRECIwd2Gui.getNextLevelExp(guiScriptSvc(), levelSum, adjustment);
		}
		return opts;
	};
	// pcf_xp's GUIScript call LUCommon.CanLevelUp (Actor.cpp:1265), via the core/LevelUp.js port
	actorServices.canLevelUp = (pc) =>
		canLevelUp(pc, gameData, classTables, levelUpCheckOpts(pc)).can;
	// overlay.2da → hcOverlays/hcLocations (InitActorTables, Actor.cpp:1808–1817)
	Object.assign(actorServices, loadOverlayTables(gameData));
	// the clskills.2da pass of InitActorTables (Actor.cpp:1679–1771): isclass bitmasks,
	// TURNLEVEL (turn undead), BOOKTYPE, 3ed CASTING/SPLTYPE and the non-proficiency penalty
	const classSkills = loadClassSkills(gameData, hf(GFFlags.RULES_3ED));
	actorServices.isclass = classSkills.isclass;
	actorServices.turnLevelOffset = classSkills.turnLevelOffset;
	if (isAnyEE({ gameType })) correctPaladinTurning(actorServices.turnLevelOffset);
	actorServices.bookTypes = classSkills.bookTypes;
	actorServices.castingStat = classSkills.castingStat;
	actorServices.iwd2SPLTypes = classSkills.iwd2SPLTypes;
	actorServices.noProfPenalty = classSkills.noProfPenalty;
	// class/kit tables (Actor.cpp:1692–1764, 2113–2131) feeding GetKitIndex/ApplyKit/GetClab —
	// without them kit lookups were always row 0 and level-up CLABs were never applied
	actorServices.class2kits = classTables.class2kits;
	actorServices.id2ClassName = classTables.id2ClassName; // class id -> clastext row (host UI)
	actorServices.getIWD2KitIndex = (kit, baseclass, strict) =>
		getIWD2KitIndex(classTables.class2kits, kit, baseclass, strict);
	actorServices.getClab = (row) => getClabForKitRow(classTables.class2kits, row);
	// ApplyClab_internal loads each clab table lazily on first use (Actor.cpp:588–591).
	// Multiclass rows such as "FI01,PR01" are never loaded: ApplyClab2MC applies the
	// base classes' clabs (Actor.cpp:762–786).
	/** Prefetch the spells a CLAB grants up to `level` (GA_<spell>/AP_<spell> cells). */
	const prefetchClassAbilities = async (clab, level = 99) => {
		const tab = clab && gameData.loadTable(clab, true);
		if (!tab) return [];
		const refs = new Set();
		for (let r = 0; r < tab.getRowCount(); r++)
			for (let c = 0; c < Math.min(level, tab.getColumnCount()); c++) {
				const m = /^(?:GA|AP)_(.+)$/i.exec(tab.queryField(r, c));
				if (m) refs.add(m[1].toUpperCase());
			}
		await Promise.all([...refs].map((ref) => cache.prefetchSpell(ref).catch(() => null)));
		return [...refs];
	};
	actorServices.levelStats = classTables.levelStats;
	actorServices.multiclassIDs = classTables.multiclassIDs;
	actorServices.dualSwap = classTables.dualSwap;
	actorServices.maxLevelForHpRoll = classTables.maxLevelForHpRoll;
	actorServices.classesiwd2 = classTables.classesiwd2;
	actorServices.className2ID = classTables.className2ID;
	// core->Get*Bonus (Interface.cpp:3953–4039) over the ability tables and gamedata's
	// style/monk bonuses (GameData.cpp) — actors read them through their services
	actorServices.getStrengthBonus = (column, value, ex) =>
		gameData.getStrengthBonus(column, value, ex);
	actorServices.getDexterityBonus = (column, value) => gameData.getDexterityBonus(column, value);
	actorServices.getConstitutionBonus = (column, value) =>
		gameData.getConstitutionBonus(column, value);
	actorServices.getLoreBonus = (column, value) => gameData.getLoreBonus(column, value);
	actorServices.getWisdomBonus = (column, value) => gameData.getWisdomBonus(column, value);
	actorServices.getWeaponStyleBonus = (style, stars, bonusType) =>
		gameData.getWeaponStyleBonus(style, stars, bonusType);
	actorServices.getMonkBonus = (bonusType, level, actor) =>
		gameData.getMonkBonus(bonusType, level, actor);
	actorServices.statConHpNormal = STAT_CON_HP_NORMAL;
	actorServices.statConHpWarrior = STAT_CON_HP_WARRIOR;

	// Thieving-skill bonus tables (Actor.cpp:2195–2238): rows become
	// [lookupValue, col0, col1, ...] for GetSkillBonus. skilldex rows are named by
	// DEX value; skillrac rows by race name (resolved via race.ids). Absent on the
	// demo disc → empty arrays → GetSkillBonus returns 0 there (faithful).
	const loadSkillTable = (ref, nameToValue) => {
		const tm = gameData.loadTable(ref, true);
		if (!tm) return [];
		const cols = tm.getColumnCount();
		const rows = [];
		for (let i = 0; i < tm.getRowCount(); i++) {
			const row = [nameToValue(tm.getRowName(i))];
			for (let j = 0; j < cols; j++) row.push(tm.queryFieldSigned(i, j));
			rows.push(row);
		}
		return rows;
	};
	actorServices.skilldex = loadSkillTable("skilldex", (n) => Number.parseInt(n, 10) || 0);
	const raceIds = cache.peekIds("race");
	actorServices.skillrac = loadSkillTable(
		"skillrac",
		(n) => raceIds?.symbolToValue?.get(String(n).toUpperCase()) ?? 0,
	);

	// --- GameControl stub: the viewport/dialog state the engine consults. The host
	// owns the camera: moveViewportTo is an assignable seam (default no-op) the host
	// wires to its centerOn. The viewport defaults to "everything" (the interim host
	// renders the whole visible area with no fog culling); the host may swap in its
	// real camera region. Dialogue flags are real storage (DialogHandler drives them). ---
	// GameControl.h state slice the engine consults (screenFlags, scale, target mode…)
	// is owned by the ported GameControl; this host object adds the viewport, dialog
	// and ChangeMap seams around it and delegates the rest (so script actions that
	// call runtime.gameControl.* — LockScroll, Formation, ZoomLock… — are live).
	// Formations (GameControl.cpp:47–81) is engine law and lives in GameControl.js; boot
	// injects only the loaded table. A missing formatio.2da still yields the all-zero
	// fallback row, exactly as the engine reader does.
	const getFormation = (formation) =>
		getFormationFromTable(gameData.loadTable("formatio", true), formation);
	// Interface::EventFlag (Interface.h:368) and the HandleEvents slice GameControl needs
	// (Interface.cpp:716–805): EF_RESETTARGET is deferred to the next frame, so a click
	// handler that raises it still sees its own target mode (HandleDoor's bash check).
	const EF_ACTION = 8; // Interface.h:156–169
	const EF_TARGETMODE = 4096;
	const EF_RESETTARGET = 2048;
	/** RunFunction (ScriptEngine.cpp) — the named-GUIScript dispatch that
	 * Interface::HandleEvents uses (Interface.cpp:754). Modules our loop drives. */
	function runGUIScript(moduleName, fnName, ...args) {
		const fn = resolveGUIScriptFunction(moduleName, fnName, gameType);
		if (!fn) {
			// Engine-side refusal (rule 12): Log works headless, hosts project it.
			Log(LogLevel.WARNING, "GUIScript", "RunFunction: {}.{} not available", moduleName, fnName);
			return null;
		}
		// Container and MessageWindow bind their services separately; upstream's
		// RunFunction supplies no Python arguments (Interface.cpp:1964–1972), so every
		// other function gets the GemRB facade — guiScriptSvc() is the port's stand-in
		// for the global `GemRB` module, a superset of dialogGuiSvc() (keymap rows and
		// EF_* handlers call things like GameControlToggleAlwaysRun, r1632/w9-UI-2).
		return dispatchGuiScriptFunction(moduleName, fnName, gameType, guiScriptSvc(), ...args);
	}
	// Host GUI hooks the GameControl input path calls (the GUIScript/window side upstream).
	const guiHooks = {
		selectionChanged: null,
		updateActionBar: null,
		resolveKey: null,
		// Python imports a keymap row's module and calls the function
		// (GUIScript.cpp:2987–2997). Engine-owned rows run in boot; the windows the
		// host owns (GUIINV/GUIREC/GUIMA/GUIOPT, MenuWindow rest/AI …) come back
		// through this hook, which returns true when it handled the function.
		runKeymapFunction: null,
		// Interface.cpp:867–882 — StartGameControl, ChangeMap(protagonist) and the
		// game window attach: the host's map entry, given the first selected PC.
		enterGame: null,
		entryFailed: null, // hosted failure at the pre-game entry boundary (Interface.cpp:2625)
		// mechanics/runtime/boot-order.md §3: the host's dev-entry recipe DevStart/DevSetup read (which
		// party, or which save). Null outside a dev entry.
		devEntry: null,
	};
	// Interface::winmgr (Interface.h "std::shared_ptr<WindowManager> winmgr", the one
	// core->GetWindowManager()). Hosts attach their WindowManager through this
	// property; the accessor publishes the same instance to core/Interface.js so every
	// ported `winmgr->…` call (e.g. Interface::DragItem's
	// `GetGameWindow()->SetCursor`, Interface.cpp:3157) reaches the live manager.
	let windowManagerRef = null;
	Object.defineProperty(guiHooks, "windowManager", {
		configurable: true,
		enumerable: true,
		get: () => windowManagerRef,
		set: (wm) => {
			windowManagerRef = wm ?? null;
			setWindowManager(windowManagerRef);
		},
	});
	// Interface::Main derives the edge-scroll step once (Interface.cpp:997–1014); from then on the
	// canonical `Interface::mousescrollspd` is the law — `SetMouseScrollSpeed` writes it
	// (`Interface.cpp:3539–3542`, the GUIOPT slider's `DisplayHelpMouseScrollingSpeed`,
	// `GUIOPT.py:335–338`) and every consumer reads it (`:3546–3549`). The port kept a boot-private
	// `liveMouseScrollSpeed` shadow plus a name-keyed branch in `setGameplayOption`, so the slider
	// moved the shadow while `getMouseScrollSpeed()` stayed at its start value (round-53 OPT53-6).
	let mouseScrollDerived = false;
	const getMouseScrollSpeed = () => {
		if (!mouseScrollDerived) {
			mouseScrollDerived = true;
			mouseScrollSpeed(
				dictionary.get("Mouse Scroll Speed") ?? 10,
				config.CapFPS ?? 0,
				VideoDriver?.getDisplayRefreshRate?.() ?? 0,
			);
		}
		return interfaceGetMouseScrollSpeed();
	};
	let dialogHandler = null; // assigned after the script runtime exists
	// Interface::ResetActionBar (Interface.h:730–734): resetting the level and asking
	// for the action-bar redraw are two halves of one call. Upstream clears only
	// ActionLevel; deleting FormationPreset here keeps a reset action row from
	// re-rendering the preset's extra button (documented port addition). GameControl
	// gets it through the services bag, the host's WindowManager through the boot
	// result, so that a right-press on window chrome can reach it
	// (Window.cpp:583–595).
	const resetActionBar = () => {
		interfaceResetActionBar(dictionary); // Interface.h:728–733
		// Port addition: the host's formation preset is cleared with the action bar.
		dictionary.delete("FormationPreset");
	};
	// Interface.cpp:1516 ASSIGN_RESREF(MainCursorsImage, "MainCursorsImage") — the
	// cursor table ResRef; Interface::LoadSprites reads it.
	const cursorRef = gameIni.getKeyAsString("resources", "MainCursorsImage");
	const scrollRef = gameIni.getKeyAsString("resources", "ScrollCursorBAM");
	if (scrollRef) setScrollCursorBam(scrollRef); // gemrb.ini [resources] override
	// Interface.cpp:1519/:1522 ASSIGN_RESREF(ButtonFontResRef, "ButtonFont") /
	// ASSIGN_RESREF(TextFontResRef, "TextFont") — the engine's default font ResRefs.
	setFontConfigResRefs({
		buttonFont: gameIni.getKeyAsString("resources", "ButtonFont"),
		textFont: gameIni.getKeyAsString("resources", "TextFont"),
	});
	// Interface::LoadSprites (Interface.cpp:1194–1226) fills the engine's cursor table
	// and hands WindowManager the standard up/down pair (:1223–1224). Upstream treats a
	// short table as fatal (:1220–1223); this host logs it and boots without cursor art,
	// where DrawCursor reports the missing sprite (rule 12).
	try {
		loadSprites({
			cursorResref: cursorRef,
			bamFactory: (ref) => cache.peekBamFactory(ref),
			imageSprite: (ref) => gameData.getAnySprite(ref, 0, 0, true),
			// GetCursorSprite (Interface.cpp:3609–3612) reads gamedata's BAM seam for the
			// text caret (TextCursorBAM, e.g. CAROT on BG2:EE); LoadSprites arms it.
			getBAMSprite: (ref, cycle, palette, silent) =>
				gameData.getBAMSprite(ref, cycle, palette, silent),
		});
	} catch (error) {
		logger.warning("GUI", "Cursor art unavailable ({}): {}", cursorRef, error.message);
	}
	// Interface::StartGameControl (Interface.cpp:701–710) runs only in the QF_ENTERGAME branch
	// (:867), so before a game is entered `gamectrl` is null and GetView("GC") finds nothing —
	// the probe GUILOAD.py:133 and GUIOPT.py use for "are we ingame?" (OPT53-7). The port builds
	// its one control here, because the host and the boot wiring hold it, but leaves the store
	// and the "GC" alias to runEnterGame's startGameControl.
	const buildGameControl = (factory, width, height) => factory(new Region(0, 0, width, height)); // :705
	const coreGameControl = buildGameControl(
		(screen) =>
			new GameControl(screen, {
				get game() {
					return gameRef.game;
				},
				// core->Time (Interface.h:380) — the ctrl-T cheat key advances an hour
				// (GameControl.cpp:1059–1061), so the GameControl needs the Time struct.
				time: timeStruct,
				getFormation,
				getCurrentArea: () => gameRef.game?.getCurrentArea() ?? null,
				displaymsg,
				// core->GetString(HCStrings) for SetDisplayText's overload (GameControl.cpp:2915–2918)
				getHCString: hcString,
				hasFeature: hf,
				// CheckVariable (GSUtils.cpp:1837) — GameControl.cpp:2245 reads
				// `CheckVariable(pc, "AR0500_Visited", "GLOBAL")`, the PST global-travel key.
				// The control was built without it, so `undefined === 1` was false forever and
				// ShouldTriggerWorldMap could never fire (wave 19 W19-S5-02).
				checkVariable: (sender, name, context) =>
					script?.runtime?.variables?.checkVariable(sender, name, context) ?? 0,
				// GameControl.cpp:2209 hands GUICommon.OpenFloatMenuWindow the click point
				// and returns; the port's facade replaces the `GemRB` global the body
				// reaches (GUICommon.py:85–89), so the control gets it as a seam.
				guiScriptFacade: () => guiScriptSvc(),
				// DrawArrowMarker (GameControl.cpp:302–316): the video driver, the WindowManager
				// (core->GetWindowManager) and gamedata for GetScrollCursorSprite (Interface.cpp:3614).
				get video() {
					return video;
				},
				get windowManager() {
					return guiHooks.windowManager ?? null;
				},
				get gameData() {
					return gameData;
				},
				// DrawSelf (GameControl.cpp:577–623): the fog renderer (core->GetFogRenderer).
				get fogRenderer() {
					return guiHooks.fogRenderer ?? getFogRenderer();
				},
				get dialogHandler() {
					return dialogHandler;
				},
				// core->config.EdgeScrollOffset (GameControl.cpp:1711; InterfaceConfig.h:79 default 5),
				// read live like upstream's config member (wave-15 W15-12). The host config is
				// partial, so the CoreSettings default stands in — the same shape engineScreenSize
				// uses for Width/Height (wave-14 S5-08: without it the engine's value was 0, the
				// edge mask never shrank, and edge scrolling could not fire).
				get edgeScrollOffset() {
					return config.EdgeScrollOffset ?? new CoreSettings().EdgeScrollOffset;
				},
				puppetRef: { name: "PuppetMarker", opcode: -1 },
				// GameControl.cpp:1824 — core->GetAudioSpatialMonitor().UpdateSoundEffects()
				updateSoundEffects: () => getAudioSpatialMonitor()?.updateSoundEffects?.(),
				// GameControl.cpp:1756 — core->GetAudioDrv()->SetListenerPosition(p + half)
				setListenerPosition: (p) => audioBackend?.setListenerPosition?.(p),
				generateAction: (text) => script?.textCompiler.generateAction(text) ?? null,
				generateActionDirect: (text, target) =>
					script?.textCompiler.generateActionDirect(text, target) ?? null,
				hasAction: (text) => script?.textCompiler.hasAction(text) ?? false,
				setCurrentContainer: (actor, container) => setCurrentContainer(actor, container),
				closeCurrentContainer: () => closeCurrentContainer(),
				getSpecialSpell: (ref) => gameData.getSpecialSpell(ref),
				getDictionary: (name, def) => dictionary.get(name) ?? def,
				getMouseScrollSpeed: () => {
					getMouseScrollSpeed(); // derives the step on first use
					return getEdgeScrollSpeed();
				},
				getScrollFrameMs,
				getMilliseconds,
				setEventFlag: (flag) => {
					setEventFlag(flag);
				},
				setMoveViewPort: (p, speed, center) => timer.setMoveViewPort(p, speed, center),
				// Interface::TogglePause (Interface.cpp:4040–4047) — GameControl.cpp:782–784 space key
				togglePause: () => togglePauseImpl(),
				// Interface.h:730–734: resetting the level and requesting a redraw are distinct.
				resetActionBar,
				displayHeadHPNames: (show, viewport) => coreGameControl.displayHeadHPNames(show, viewport),
				cursorAt,
				getCursorSprite,
				setScrollCursor: (orient, spriteNum) => {
					// Interface::GetScrollCursorSprite (Interface.cpp:3614–3621) — canonical in
					// core/Interface.js. GameControl.cpp:438–444 installs it on the enclosing
					// window ("set these cursors on game window so they are universal"),
					// View::window = the game window; null clears it (:444).
					const win = guiHooks.windowManager?.getGameWindow?.() ?? null;
					if (!win) {
						// rule 12: a scroll cursor with no game window drops nothing silently
						if (orient !== null) {
							logger.warning("GUI", "Scroll cursor {} dropped: no game window", spriteNum);
						}
						return;
					}
					win.setCursor(
						orient === null ? null : getScrollCursorSprite(orient, spriteNum, gameData),
					);
				},
				resolveKey: (key, mod) => guiHooks.resolveKey?.(key, mod) ?? false,
				getFirstSelectedActor: () => gameRef.game?.selected[0] ?? null, // Interface.cpp:3594–3600
			}),
		config.Width ?? 0,
		config.Height ?? 0,
	);
	// Interface::gamectrl canonical store (core->GetGameControl) — set by runEnterGame's
	// startGameControl (:701–710, :867), as upstream.
	// core->GetDictionary() slice for the GameControl options (Interface.cpp LoadConfig);
	// Interface::vars canonical store (Interface.h; GetDictionary (Interface.cpp:2015–2018))
	const dictionary = getDictionary();
	// InitializeVarsWithINI (Interface.cpp:2313–2383) seeds GemRB's defaults.ini;
	// entries the host already set keep priority, exactly like GemRB.cfg (Interface.cpp:2346–2350).
	// Interface.cpp:446 — upstream logs this WARNING when InitializeVarsWithINI fails
	if (
		!initializeVarsWithINI({
			dictionary,
			config,
			iniText: config.iniText ?? null, // the host's stored copy of gem-<INIConfig>
			defaultsText: UNHARDCODED_SHARED["defaults.ini"],
		})
	)
		logTo(logger, LOG_LEVEL.WARNING, "Core", "Unable to set dictionary default values!");
	applyEnhancedEditionDefaults(hf, dictionary);
	// Interface.cpp:315–316 — `vars = std::move(config.vars); vars.Set("MaxPartySize",
	// config.MaxPartySize)`: the authored [vars] section and the party cap live in the GUI
	// dictionary. The port built config.vars and nobody read it, so GameCheck.maxPartySize()
	// always fell back to the hard-coded 6 and `getVar("MaxPartySize")` answered 0.
	for (const [key, value] of config?.vars ?? []) dictionary.set(key, value);
	if (config && config.MaxPartySize !== undefined)
		dictionary.set("MaxPartySize", config.MaxPartySize);
	// Interface.cpp:473–479 (ctor, right after the video display is created):
	// Time.ticksPerSec is half the "Maximum Frame Rate", then ApplyTooltipDelay
	// turns the "Tooltips" variable into WindowManager::ToolTipDelay.
	applyMaximumFrameRate(timeStruct, dictionary);
	applyTooltipDelay(hf, dictionary);
	// Canonical GetString seams for engine-side callers without a seams argument
	// (IESubtitles::SubtitleAtFrame, Interface.cpp:2192)
	setGetStringSeams({
		getStringFrom: (r, f) => (tlkImporter ? tlkImporter.getString(r, f) : rawString(r)),
		dictionary,
		hasFeature: hf,
		strings2: altStringSeams,
	});
	coreGameControl.DialogueFlags = 0; // the boot game starts unpaused
	coreGameControl.screenFlags = 1 << 0; // ScreenFlags::CenterOnActor (GameControl.h)
	const hasScreenFlag = (flag) => Boolean(coreGameControl.getScreenFlags() & (1 << flag));
	// Interface::CurrentContainer/UseContainer canonical in core/Interface.js.
	// The extra per-actor eligibility read below is a host-side addition (upstream
	// GetCurrentContainer takes no actor, Interface.cpp:3475–3478).
	let containerActor = null;
	const containerEvents = { onOpen: null, onClose: null };
	/** Interface::SetCurrentContainer (Interface.cpp:3492–3500): abort when the
	 * first selected PC is not the actor that opened the container. */
	const setCurrentContainer = (actor, container, open = false) => {
		interfaceSetCurrentContainer(actor, container, open, () =>
			gameRef.game?.getFirstSelectedPC(false),
		);
		containerActor = interfaceGetCurrentContainer() ? actor : null;
		if (open && containerActor) containerEvents.onOpen?.(actor, container);
	};
	/** Interface::CloseCurrentContainer (Interface.cpp:3480–3490): drop the
	 * UseContainer flag, remove an emptied ground pile, then clear the pointer.
	 * The GUI window itself closes through the HandleGUIBehaviour container block. */
	const closeCurrentContainer = () => {
		const result = interfaceCloseCurrentContainer({
			cleanupContainer: (c) => c.getCurrentArea()?.tileMap?.cleanupContainer(c),
		});
		if (result === 0) {
			containerActor = null;
			containerEvents.onClose?.();
		}
		return result;
	};
	const getCurrentContainer = (actor) => {
		const container = interfaceGetCurrentContainer();
		if (containerActor !== actor) return null;
		const area = gameRef.game?.getCurrentArea();
		return area &&
			actor.getCurrentArea() === area &&
			!(actor.getStat(IE.IE_STATE_ID) & IE.STATE_DEAD) &&
			!(container.Flags & CONT_DISABLED) &&
			area.tileMap?.getContainers().includes(container)
			? container
			: null;
	};
	const unavailableAreas = new Set(); // changeMap cache-miss dedup (async deviation)
	const viewportEvents = { onMove: null }; // host camera follows the script viewport
	const gameControl = {
		// GameControl::DialogueFlags (GameControl.cpp:2816–2820) live on the ported control.
		inDialog: () => coreGameControl.inDialog(),
		getDialogueFlags: () => coreGameControl.getDialogueFlags(),
		setDialogueFlags: (flags, op) => coreGameControl.setDialogueFlags(flags, op),
		// GameControl::SetDisplayText (GameControl.cpp:2909–2918) — SetPause, the journal and
		// Game::AddExperience write the ONSCREEN_TEXT line through this bag (PAU-6).
		setDisplayText: (text, time) => coreGameControl.setDisplayText(text, time),
		// core->GetGameControl() reticle and target-mode calls made through the actor, map
		// and script bags (audit-gamecontrol-facade-2026-12-12 GCF-1…3):
		// Actor::Draw → DrawTargetReticle (Actor.cpp:8799), Map::DrawMap → DrawTargetReticles
		// (Map.cpp:963), Bash → SetTargetMode(Attack) (Actions.cpp:6661).
		drawTargetReticleForActor: (target, p, offset) =>
			coreGameControl.drawTargetReticleForActor(target, p, offset),
		drawTargetReticles: () => coreGameControl.drawTargetReticles(),
		getTargetMode: () => coreGameControl.getTargetMode(),
		setTargetMode: (mode) => coreGameControl.setTargetMode(mode),
		hasDialogParticipant: (entity) => dialogHandler?.inDialog(entity) ?? false,
		// CUTSKIP-1: actions 387 and trigger 0xeb share the control's skip state
		setCutSceneBreakable: (breakable) => coreGameControl.setCutSceneBreakable(breakable),
		cutSceneBroken: () => coreGameControl.cutSceneBroken(),
		// ScreenFlags::Cutscene only (GameControl.cpp:2732–2736; Scriptable.cpp:285)
		inCutscene: () => hasScreenFlag(ScreenFlags.Cutscene),
		// Interface::InCutSceneMode(checkDialog = true) (Interface.cpp:2457–2468):
		// flag OR in-dialog; what every `core->InCutSceneMode()` caller sees.
		inCutSceneMode: (checkDialog = true) =>
			hasScreenFlag(ScreenFlags.Cutscene) || (checkDialog && coreGameControl.inDialog()),
		// Interface::GetCutSceneRunner / SetCutSceneRunner canonical in Interface.js (Interface.h:453–455)
		getCutSceneRunner: () => interfaceGetCutSceneRunner(),
		setCutSceneRunner: (actor) => interfaceSetCutSceneRunner(actor),
		// Interface::SetCutSceneMode (Interface.cpp:2440–2453) canonical in Interface.js:
		// GameControl mode, HIDE_CUT views, CloseTopWindow on entry, runner cleared on exit.
		setCutSceneMode: (mode) => {
			if (inDebugMode(DebugMode.CUTSCENE))
				logTo(
					logger,
					LOG_LEVEL.MESSAGE,
					"Cutscene",
					mode ? "cutscene mode on" : "cutscene mode off",
					{
						runner: interfaceGetCutSceneRunner()?.getScriptName?.() ?? null,
					},
				);
			interfaceSetCutSceneMode(Boolean(mode), {
				gameControl: coreGameControl,
				runGUI: (m, f) => runGUIScript(m, f),
				game: gameRef.game, // CS_HIDEGUI (Interface.cpp:1846–1848)
			});
		},
		viewport: () => gcViewport,
		// GlobalTimer.doStep drives these to pan/shake the camera. Update the engine
		// viewport and let the host camera follow (GameControl.cpp:1760–1828).
		// The ported MoveViewportTo/MoveViewportUnlockedTo (GameControl.cpp:1749–1828) own
		// the camera; GlobalTimer pans/shakes through them.
		moveViewportTo: (p, center, speed) => {
			const moved = coreGameControl.moveViewportTo(p, center, speed);
			viewportEvents.onMove?.(gcViewport.origin);
			return moved;
		},
		moveViewportUnlockedTo: (p, center) => {
			coreGameControl.moveViewportUnlockedTo(p, center);
			viewportEvents.onMove?.(gcViewport.origin);
			return true;
		},
		/** MoveBetweenAreasCore sets ScreenFlags::CenterOnActor (GSUtils.cpp:1447). */
		requestCenterOnActor() {
			coreGameControl.setScreenFlags(ScreenFlags.CenterOnActor, BitOp.OR);
		},
		// --- delegates to the ported GameControl (script-action surface) ---
		getScreenFlags: () => coreGameControl.getScreenFlags(),
		setScreenFlags: (flag, op) => coreGameControl.setScreenFlags(flag, op),
		getViewport: () => gcViewport,
		getScalePercent: () => coreGameControl.getScalePercent(),
		setScalePercent: (level, force) => coreGameControl.setScalePercent(level, force),
		getFormationOffset: (formation, pos) => coreGameControl.getFormationOffset(formation, pos),
		selectActor: (whom, type) => coreGameControl.selectActor(whom, type),
		resetTargetMode: () => coreGameControl.resetTargetMode(),
		shouldRun: (actor) => coreGameControl.shouldRun(actor),
		onMouseDown: (me, mod) => coreGameControl.onMouseDown(me, mod),
		onMouseUp: (me, mod) => coreGameControl.onMouseUp(me, mod),
		// GameControl::DrawSelf's outline passes (GameControl.cpp:465–553, 583–585)
		outlineInfoPoints: () => coreGameControl.outlineInfoPoints(),
		outlineDoors: () => coreGameControl.outlineDoors(),
		outlineContainers: () => coreGameControl.outlineContainers(),
		/** GameControl::overMe — the hovered scriptable (set by mouse-over). */
		get overMe() {
			return coreGameControl.overMe;
		},
		set overMe(v) {
			coreGameControl.overMe = v;
		},
		get dialogHandler() {
			return dialogHandler;
		},
		get debugFlags() {
			return coreGameControl.debugFlags;
		},
		set debugFlags(v) {
			coreGameControl.debugFlags = v;
		},
		/**
		 * ChangeMap (GameControl.cpp:2759–2797). Swap the displayed map to the
		 * actor's area when it differs from Game.currentArea (or forced): end any
		 * dialog, enter the destination through Game.getMap(change=true), then
		 * center the viewport on the actor unless a cutscene owns it. Called once
		 * per tick from the game loop (Interface.cpp:1908–1911) before UpdateScripts.
		 * Async deviation: GemRB loads the destination synchronously inside GetMap;
		 * here a cache miss returns null, so surface travel-unavailable once per
		 * destination and retry next tick (the host prefetches on that event).
		 */
		changeMap(pc, forced = false) {
			const g = gameRef.game;
			if (!g) return false;
			if (forced || (pc && resref(pc.AreaName) !== resref(g.currentArea))) {
				// SetDisabled(true)/ClearMouseState() — the host swaps its view
				// synchronously once the area is prepared, so no disabled window.
				dialogHandler?.endDialog();
				// overMe = nullptr — the host clears its hover state on the swap.
				let map;
				if (pc) {
					map = g.getMap(pc.AreaName, true);
				} else {
					const oldMaster = g.lastMasterArea;
					map = g.getMap(g.currentArea, true);
					g.lastMasterArea = oldMaster;
				}
				const area = pc ? pc.AreaName : g.currentArea;
				if (!map) {
					const key = upper(area);
					if (!unavailableAreas.has(key)) {
						unavailableAreas.add(key);
						emitDebugEvent({ type: "travel-unavailable", area, actor: pc ?? null });
					}
					return false;
				}
				unavailableAreas.delete(upper(area));
				if (!gameControl.inCutSceneMode())
					coreGameControl.setScreenFlags(ScreenFlags.CenterOnActor, BitOp.OR);
				// SetDisabled(false)/window.Focus() — host seam.
			}
			if (pc && hasScreenFlag(ScreenFlags.CenterOnActor)) {
				gameControl.moveViewportTo(pc.Pos, true);
				coreGameControl.setScreenFlags(ScreenFlags.CenterOnActor, BitOp.NAND);
			}
			return true;
		},
	};
	// one viewport Region: the ported control's (GameControl.h viewport), shared with the
	// GlobalTimer and the script viewport gate. The host sizes it to its drawing surface.
	const gcViewport = coreGameControl.viewport;
	gcViewport.w = 0x7fff;
	gcViewport.h = 0x7fff;
	actorServices.gameControl = gameControl;
	// core->InCutSceneMode()/GetCutSceneRunner() as the injected service seam that
	// Actor/Game/Map read (Interface.cpp:2457, Interface.h:455).
	actorServices.inCutSceneMode = () => gameControl.inCutSceneMode();
	actorServices.getCutsceneRunner = () => gameControl.getCutSceneRunner();
	actorServices.getFirstSelectedPC = (forced) => gameRef.game?.getFirstSelectedPC(forced) ?? null;

	/** The services IniSpawn reads (IniSpawn.cpp: GetIniFile, core->, gamedata->). */
	function iniSpawnServices() {
		return {
			get game() {
				return gameRef.game;
			},
			timeStruct,
			getDictionary: () => dictionary,
			// GetIniFile (IniSpawn.cpp:30–49): a missing INI is normal, so it stays silent.
			openIni: (ref) => {
				const bytes = scheduler.getBytesSync(ref, extToType("ini"));
				return bytes ? parseIni(new TextDecoder("windows-1252").decode(bytes), ref) : null;
			},
			checkVariable: (sender, name, context) =>
				script?.runtime?.variables?.checkVariable(sender, name, context) ?? 0,
			setVariable: (sender, name, value, context) =>
				script?.runtime?.variables?.setVariable(sender, name, value, context),
			checkPointVariable: (sender, name, context) =>
				script?.runtime?.variables?.checkPointVariable(sender, name, context),
			setPointVariable: (sender, name, point, context) =>
				script?.runtime?.variables?.setPointVariable(sender, name, point, context),
			getObjectCount: (sender, object, anyone) =>
				script?.runtime?.matching?.getObjectCount(sender, object, anyone) ?? 0,
			getCreature: (ref) => gameData.getCreature(ref),
			moveBetweenAreasCore: (actor, area, position, face, adjust) =>
				moveBetweenAreasCore(gameRef.game, actor, area, position, face, adjust),
			runFunction: (module, fn) => guiScriptEngine.runFunction(module, fn),
			JP_INITPOS,
			SELECT_NORMAL: 0,
			changeMap: (pc, forced) => gameControl.changeMap(pc, forced),
		};
	}

	// GetMap -> Game.LoadMap -> the ARE importer over prefetched resources.
	/**
	 * The area's terrain, as AREImporter::GetMap/ChangeMap build it (AREImporter.cpp:
	 * 370–410, 1432–1450): the WED's TileMap overlays from their TIS (the `{wed:.7}N`
	 * tilemap and `N` tilesets at night for extended-night areas), the doors' tile
	 * indices (GetDoorIndices, WEDImporter.cpp:223–257) and the wall polygons.
	 */
	// ImageMgr (AREImporter.cpp:396, WMPImporter.cpp:109), through the resource cache.
	const mapImage = (ref) =>
		cache.peekMosSprite(ref) ?? cache.peekImageMgr(ref)?.getSprite2D() ?? null;

	/**
	 * ReadAutonoteINI (AREImporter.cpp:50–57): PST's built-in map notes, a loose file in the game
	 * folder. Read once per game, like upstream's file-static INInote; a game without the file
	 * answers null, as every game but classic PST does.
	 */
	let autonoteIni;
	const getAutonoteIni = () => {
		if (autonoteIni === undefined) {
			const stream = FileStream.openFile(pathJoin(config.GamePath ?? "", "autonote.ini"));
			autonoteIni = stream
				? parseIni(new TextDecoder("windows-1252").decode(stream.read(stream.size)), "autonote")
				: null;
			if (!stream) logger.message("AREImporter", "no autonote.ini in the game folder");
		}
		return autonoteIni;
	};

	/**
	 * The WED/TIS half of AREImporter::GetMap and ChangeMap (AREImporter.cpp:361–422): read
	 * the day or the `N` night WED into the TileMap, then the door tile indices
	 * (GetDoorIndices). On a day/night change the doors keep their open state. Returns the
	 * WED, or null when the tileset is missing ("No tile map available").
	 */
	function changeMapTerrain(map, wedName, day, keepDoorState) {
		const ref = day ? wedName : `${wedName.slice(0, 7)}N`;
		const wed = cache.peekWed(ref);
		if (!wed) {
			logTo(logger, LOG_LEVEL.ERROR, "AREImporter", `No tile map available (${ref}).`);
			return null;
		}
		const tm = map.tileMap;
		tm.clearOverlays();
		getTileMap(wed, tm, {
			getTis: (r) => cache.peekTis(r),
			existsTis: (r) => cache.existsTis(r),
			makeOverlay: (size) => new TileOverlay(size, { game, hasFeature: hf }),
			extendedNight: !day,
			getMilliseconds,
		});
		// AREImporter.cpp:395–401,1447–1456 — use the matching small map.
		// Night art is optional and a missing replacement keeps the current map.
		map.SmallMap = mapImage(ref) ?? map.SmallMap ?? (day ? null : mapImage(wedName));
		map.DayNight = day;
		tm.updateDoors();
		// door tiles: each door's WED entry names its tile cells and which slot is closed
		// (WEDImporter::GetDoorIndices, WEDImporter.cpp:223–259 — the miss logs the ERROR).
		for (const door of tm.getDoors()) {
			const d = getDoorIndices(wed, String(door.ID ?? ""));
			if (!d) continue;
			const oldOpen = door.isOpen();
			door.setTiles([...d.tiles]);
			// GetDoor (AREImporter.cpp:904–907) reverses the base state for PST.
			// ChangeMap (AREImporter.cpp:414–420) only replaces tile indices.
			if (!keepDoorState)
				door.closedIndex = Number(d.baseClosed !== Boolean(hf(GFFlags.REVERSE_DOOR)));
			// reset the open state to the one in the old wed (AREImporter.cpp:415–419)
			if (keepDoorState) door.setDoorOpen(oldOpen, false, 0);
		}
		tm.updateDoors();
		return wed;
	}

	/** The area load's terrain (AREImporter::GetMap): the night WED at night in an
	 * extended-night area, then the walls. */
	/**
	 * The WED an area's doors resolve against. AREImporter.cpp:361–422 loads the tile map
	 * before the door table, so `GetDoorIndices` (:904) can fill each door's overlay cells
	 * and base state; an extended-night area at night reads the `{wed:.7}N` replacement.
	 * loadAreaTerrain reuses the same memoized parse for the overlays/TIS.
	 */
	function preloadWed(record, name) {
		// importArea tolerates a missing area record; a missing WED then simply leaves the
		// doors unresolved (importArea's `wed` seam is optional).
		if (!record?.header) return null;
		const wedName = record.header.wedResRef || name;
		const night = Boolean(record.header.isExtendedNight) && !(game.isDay?.() ?? true);
		return (night ? cache.peekWed(`${wedName.slice(0, 7)}N`) : null) ?? cache.peekWed(wedName);
	}

	function loadAreaTerrain(map, record) {
		const wedName = record.header.wedResRef || map.getScriptName?.();
		map.WEDResRef = wedName;
		const night = Boolean(record.header.isExtendedNight) && !(game.isDay?.() ?? true);
		const wed =
			(night ? changeMapTerrain(map, wedName, false, false) : null) ??
			changeMapTerrain(map, wedName, true, false);
		if (wed) map.setWallGeometry(wed);
	}

	const game = new Game({
		gameData,
		displaymsg,
		// core->HasFeedback(FT_MISC): the experience (Game.cpp:1255) and reputation (:1398) messages.
		// Unsupplied, the default "off" hid both in every game (GAMEFEEDBACK-1).
		hasFeedback,
		// PathFinderScheduler::Start(config.PathfinderThreadsCount, config.PathfinderMainThreadMode)
		// (Interface.cpp:673): the two settings were parsed and never consumed (wave-16
		// W16-S1-05). No host supplies a worker seam yet, so the count stays a recorded number
		// and the main-thread mode decides immediate vs queued resolution.
		pathFinderScheduler: new PathFinderScheduler({
			mode: config.PathfinderMainThreadMode ?? new CoreSettings().PathfinderMainThreadMode,
			workerCount: config.PathfinderThreadsCount ?? -1,
		}),
		// GAMImporter.cpp:202–205 uses Interface::LoadInitialValues; the injected
		// filesystem is rooted at GamePath (game-sources.js), so its root is "".
		loadInitialValues: (scope, vars) =>
			loadInitialValues(scope, vars, { config: { GamePath: "" } }),
		// Interface::EventFlag (Interface.h:368) — Game::SetControlStatus raises
		// EF_CONTROL (Game.cpp:1409–1416) and HandleEvents consumes it from the loop.
		setEventFlag: (flag) => {
			setEventFlag(flag);
		},
		// core->GetDictionary() — Heal Party on Rest, Bored Timeout, infravision, PlayMode
		getDictionary: (name, def) => dictionary.get(name) ?? def,
		// Game::CastOnRest's delivery (Game.cpp:2075–2218 → Rest.js): upstream calls
		// caster->DirectlyCastSpell(target, resref, 0, true, true) (Game.cpp:2105/2107/2122).
		castRestSpell: (caster, target, ref, level, keepStance, deplete) =>
			caster.directlyCastSpell(target, ref, level, keepStance, deplete),
		// ApplyRestSpell (Game.cpp:2061–2071): core->ApplySpell at the caster's level for the spell
		applyRestSpell: (caster, target, ref) => {
			const spell = gameData.getSpell(ref);
			if (!spell) {
				Log(LogLevel.WARNING, "Game", "ApplyRestSpell: there is no spell {}", ref);
				return;
			}
			const level = caster.getCasterLevel(spell.SpellType);
			gameData.freeSpell(spell, ref, false);
			spellCore.applySpell(ref, target, caster, level);
		},
		// core->GetTokenDictionary(): the script runtime's map (SetToken, <TOKEN> strings)
		getTokenDictionary: () => tokenDictionary,
		// Game.cpp:1072–1101 — the journal feedback seams. Without these the four
		// defaults (silent string lookups + a no-op emit) made "Journal updated" text and
		// its base-string sound dead end-to-end (w9-GAMESCRIPT-1).
		journalOptions: {
			hasMiscFeedback: () => hasFeedback(FT.MISC), // core->HasFeedback(FT_MISC)
			getString: (strref) => getString(strref, STRING_FLAGS.RESOLVE_TAGS), // core->GetString
			// DisplayMessage::GetStringReference(HCStrings::JournalChange) — strings.2da index
			getConstantStrRef: (hc) => displaymsg.getStringReference(hc),
			// core->strings->GetStringBlock(…).Sound — the base string's own sound (pst/bg2)
			getStringSound: (strref) =>
				tlkImporter?.getStringBlock(strref, STRING_FLAGS.RESOLVE_TAGS)?.Sound ?? "",
			emit: (event) => {
				switch (event.type) {
					case "onscreen": // GameControl::SetDisplayText(ref, 120)
						gameControl.setDisplayText?.(event.constant, event.duration);
						break;
					case "markup": // displaymsg->DisplayMarkupString
						displaymsg.displayMarkupString(event.text);
						break;
					case "sound": // GetAudioPlayback().Play(sound, Dialog, Dialog)
						playSoundRes(event.sound, {
							preset: AudioPreset.DIALOG,
							channel: SFXChannel.DIALOG,
						});
						break;
					default:
						logger.warning("Game", "journal feedback: unknown emit type {}", event.type);
				}
			},
		},
		onDebugEvent: emitDebugEvent,
		// Game.cpp:76–84 classifies master areas during Game construction.
		loadTable: (ref) => gameData.loadTable(ref, true),
		hasFeature: hf,
		time: timeStruct,
		gameControl,
		inCutSceneMode: () => gameControl.inCutSceneMode(),
		getCutsceneRunner: () => gameControl.getCutSceneRunner(),
		// GSUtils.cpp:1443 — MoveBetweenAreasCore flags the viewport to center on
		// the traveling party member; ChangeMap consumes it (GameControl.cpp:2791).
		centerOnActor: () => gameControl.requestCenterOnActor(),
		getFirstSelectedPC: (forced) => game.getFirstSelectedPC(forced),
		// Interface::GetWorldMap (Interface.cpp:1299–1309) — FindAndSetCurrentMap then
		// GetWorldMap(index); the WMP array is loaded with the campaign (LoadGame).
		getWorldMap: worldMapFor,
		createMovement,
		swapOutArea: writeCachedArea,
		// Game.cpp:820 `delete map` — the Map's WED/TIS go with it (r1703).
		forgetMapResources: (map) => cache.forgetMapTerrain(map),
		loadMapResource: (name) => {
			const record = cache.peekArea(name);
			// AREImporter.cpp:361–422 — the WED before the doors (GetDoorIndices :904).
			const doorWed = preloadWed(record, name);
			// AREImporter.cpp:1434 — GetMap opens the *day* WED and builds the TileMap
			// before the Map, because Map::FogMapSize (`Map.cpp:693–699`) is
			// `TMap->XCellCount * 2 + largefog` and those counts are the WED overlays' max
			// (`TileMap.cpp:125–132`). An empty TileMap made the ctor guess from the searchmap:
			// 8 of 18 shipped areas got one fog row too many and `exploreTile` accepted a cell
			// the oracle reports out of bounds (FOG21-F2, r2138). Night art is *not* consulted
			// here — upstream switches WEDs in ChangeMap after the masks exist.
			const wedCells = overlayCellCounts(
				cache.peekWed(record?.header?.wedResRef || name) ?? doorWed,
			);
			const map = importArea(record, {
				gameData,
				wed: doorWed,
				actorServices,
				game,
				hasFeature: hf,
				roll: interfaceRoll, // AREImporter.cpp:1196 RAND(0, startFrameRange-1)
				// MakeTileProps (AREImporter.cpp:183–260) builds the packed terrain the Map
				// ctor takes (Map.cpp:187–191) — the WED-sized SR/HT/LM channels, packed once.
				tileProps: makeTileProps(cache.peekSearchmap(name)),
				// container/door registry — ground piles (Map.GetPile) add their own
				// heap containers here; fog/pathfinding use the searchmap, not this.
				// core->config.UseAsLibrary (TileMap.cpp:228): library mode keeps an emptied pile,
				// because the area is a template rather than live play (wave-17 S2-03).
				tileMap: new TileMap({
					services: { useAsLibrary: Boolean(config.UseAsLibrary) },
					XCellCount: wedCells.w,
					YCellCount: wedCells.h,
				}),
				mapServices: {
					gameControl,
					// PathFinder.cpp:345,437 — GetMilliseconds(): the 15 s guard of the searches the
					// map runs itself. Unsupplied, every one of them had no time limit (r2197).
					getMilliseconds,
					// Map::SetBackground (Map.cpp:3479) — GetResourceHolder<ImageMgr>. Unsupplied, a
					// changed background was always reported missing and never drawn (r2197).
					getImageMgr: (ref) => cache.peekImageMgr(ref),
					// AREImporter.cpp:1446–1458 hands the small map to the Map constructor, so PST's
					// notes (small-map coordinates) can be placed; changeMapTerrain swaps in the
					// night one afterwards.
					smallMap: mapImage(record?.header?.wedResRef || name),
					textEncoding: textEncodingLabel,
					getAutonoteIni,
					// Scriptable.cpp:833, Spell.cpp:298 — non-actors also use the core projectile server.
					spellServices: fxServices,
					// Map::IsVisible/IsExplored (Map.cpp:2709–2717) and MapControl::DrawSelf
					// (MapControl.cpp:151) read `GameControl::DebugFlags`, a static the INI's
					// GCDebug seeds (Interface.cpp:325) and the cheat keys flip. Nothing supplied
					// the seam, so every debug fog/wall view was inert (r2063).
					getDebugFlags: () => GameControl.DebugFlags,
					// Highlightable.cpp:231,288 (`core->Roll(1, skill/2, 0)`) and :143,281
					// (`RAND(1,20)`) — the trap/lock dice. The seam was never supplied, so every
					// classic detect/disarm check and every IWD2 disarm/bash ran with a constant
					// roll of 0: Find Traps 60 against difficulty 30 was detected on no roll at
					// all, and every disarm attempt failed and sprang the trap (R17-TH-01, r2107).
					roll: (dice, size, add) => interfaceRoll(dice, size, add),
					// Map::LoadIniSpawn → new IniSpawn(map, ref) (Map.cpp:2802–2810; IniSpawn.cpp)
					// — the core->/gamedata-> reach of the PST/IWD spawn.ini law. r1708: this
					// bundle did not exist, so SPAWN_INI areas never spawned anything.
					iniSpawnServices: iniSpawnServices(),
					// Map.cpp:2740–2754 — SetAmbients builds the area's EFX reverb from the
					// ARE's numeric reverb id, or from the WED ref through reverbs.2da
					// (MapReverb.cpp:23–27, 75–99). Without this seam Map.reverb stays null
					// and every area reported the GENERIC default (r1498).
					createMapReverb: (env, idOrRef) => {
						const loadTable = (ref, silent = true) => gameData.loadTable(ref, silent);
						const id =
							typeof idOrRef === "string"
								? MapReverb.obtainProfile(idOrRef, loadTable)
								: (idOrRef ?? EFX_PROFILE_REVERB_INVALID);
						return new MapReverb(env, id, { loadTable });
					},
					// Door::SetDoorOpen refreshes the target cursor (Door.cpp:138).
					setEventFlag,
					// Map.cpp:230/:2749 — core->GetAmbientManager().RemoveAmbients
					ambientMgr: getAmbientManager(),
					// Map.cpp:2632 — core->GetMusicMgr() playlist law (:2637-2669)
					musicMgr: getMusicMgr(),
					// Interface.cpp:982-993 — musiclist lookups for PlayAreaSong
					getMusicPlaylist: (idx) => getMusicPlaylist(idx),
					disableMusicPlaylist: (idx) => disableMusicPlaylist(idx),
					// Map.cpp:2230 — GameScript::TimeOfDay(0) (Triggers.cpp:3975–3988):
					// DAY is hours 7–21; dusk/dawn/night count as night.
					timeOfDay: () => {
						const g = gameRef.game;
						if (!g) return 0;
						const hour = g.time?.getHour?.(g.gameTime) ?? 0;
						return timeOfDay(hour, TIMEOFDAY.DAY);
					},
					// Map.cpp:3073/:3113 — core->GetAudioSpatialMonitor().UpdateSoundEffects()
					updateSoundEffects: () => getAudioSpatialMonitor()?.updateSoundEffects?.(),
					// core->DitherSprites (Interface.h:703), set by Enable/DisableSpriteDither
					get ditherSprites() {
						return coreFlags.DitherSprites;
					},
					// ActorSpottedByPlayer's bestiary lookup (Map.cpp) — CharAnimations statics
					getAvatarsCount: () => charAnimationsFactory.getAvatarsCount(),
					getAvatarStruct: (row) => charAnimationsFactory.getAvatarStruct(row),
					// Particles::SetBitmap's new CharAnimations(FragAnimID, 0) (Particles.cpp:79)
					createCharAnimations: charAnimationsFactory,
					films: areaFilms, // AREAFILM-1
					// AreaAnimation::InitAnimation → gamedata->GetFactoryResource (AreaAnimation.cpp:53)
					getFactoryResource: (ref) => cache.peekBamFactory(ref),
					displaymsg,
					// r2299 (MECH-2): Highlightable::TryPickLock / TryDisarm (Highlightable.cpp)
					// share `gamedata->GetXPBonus(XP_LOCKPICK|XP_DISARM, level)` and call
					// `core->GetGameControl()->ResetTargetMode()`. Neither seam was supplied, so
					// every picked lock and removed trap shared 0 XP and left the target mode on.
					getXPBonus: (bonusType, level) => gameData.getXPBonus(bonusType, level),
					resetTargetMode: () => coreGameControl?.resetTargetMode?.(),
					// OverHeadMsg::Draw seams for containers/doors/info-points (:140–194)
					video: () => video,
					getTextFont: overheadFont,
					getGameControl: () => coreGameControl,
					// Map::HandleAutopauseForVisible's core->Autopause(AUTOPAUSE::ENEMY)
					autopause: (flag, target) => autopauseImpl(flag, target),
					// Highlightable::SetTrapDetected (Highlightable.cpp:262–266).
					autopauseTrap: (target) => autopauseImpl(AUTOPAUSE.TRAP, target),
					getDictionaryValue: (name, def) => dictionary.get(name) ?? def,
					// DisplayTrackString's core->GetTokenDictionary()/GetString (Map.cpp:3419)
					getTokenDictionary: () => tokenDictionary,
					getString: (strref, flags) => getString(strref, flags),
					// Interface::UpdateString (Interface.cpp:1345–1352) — MapNote's text
					// ctor allocates a dynamic strref (Map.cpp:149–153) via the TLK
					// override table (wired r1457).
					updateString: (ref, text) => interfaceUpdateString(ref, text, { strings: tlkImporter }),
					inCutSceneMode: () => gameControl.inCutSceneMode(),
					getCutsceneRunner: () => gameControl.getCutSceneRunner(),
					onDebugEvent: emitDebugEvent,
					// Map/TileMap/AREImporter library-mode branches (Map.cpp:1700–1710,
					// AREImporter's FORCE_AREA_SCRIPT fallback) test this as a value.
					useAsLibrary: Boolean(config.UseAsLibrary),
					scriptRuntime: script?.runtime ?? null,
					// Map.cpp:424–628 UpdateScripts calls UpdateActorState per actor —
					// this is where the attack projectile launches at swing frame 8.
					updateActorState: (actor) => actor.updateActorState?.(),
					// Map.cpp:2445 GenerateQueues finalizes deaths (STATE_DEAD lands
					// in CheckOnDeath once the dying action/animation clears).
					checkOnDeath: (actor) => actor.checkOnDeath(),
					// Door::ToggleTiles open/close sounds
					playSound: (ref, pos, preset, channel) => playSoundRes(ref, { pos, preset, channel }),
					// Map::ChangeMap → AREImporter::ChangeMap: the day/night tileset swap. The
					// searchmap/lightmap TileProps stay the host's (composeAreaView).
					changeMapTileset: (m, day) => Boolean(changeMapTerrain(m, m.WEDResRef, day, true)),
				},
			});
			if (map && record) loadAreaTerrain(map, record);
			return map;
		},
	});
	gameRef.game = game;
	actorServices.game = game;
	setGame(game); // Interface::SetGame (Interface.h:484) — canonical core->GetGame() home
	// Interface.h:370 owns a default-constructed extractor even for a new game;
	// LoadGame replaces it with the extractor for the selected SAV (Interface.cpp:2538).
	game.services.saveGameAREExtractor = new SaveGameAREExtractor();
	// bind the opcode handlers now that the Game/GameData exist (ctx is spread)
	fxctx.game = game;
	fxctx.gameData = gameData;
	// core->GetResRefFrom2DA (Interface.cpp:4106–4124) returns three output ResRefs.
	fxctx.getResRefFrom2DA = (ref) =>
		interfaceGetResRefFrom2DA(ref, { loadTable: (name) => gameData.loadTable(name) });
	// core->InCutSceneMode() (six FXOpcodes checks, e.g. MovementRateModifier :4095) and
	// gamedata->GetSpellAbilityDie (:1537, 2347) — the handler defaults were constants
	fxctx.inCutSceneMode = () => gameControl.inCutSceneMode();
	fxctx.getSpellAbilityDie = (target, which) => gameData.getSpellAbilityDie(target, which);
	// core->GetGUIScriptEngine()->RunFunction("GUIWORLD", "DeathWindowPlot", false) —
	// the party-wipe plot window after fx_death (FXOpcodes.cpp:1514–1516) and
	// fx_stone_to_flesh's petrify check (:4361–4364). r1650 W10-OPC-11: the handler's
	// `ctx.onEveryoneDead?.()` was never installed, so a wipe ran nothing.
	// The `false` is upstream's report_error flag, not a script argument: passed as one, it
	// reached DeathWindowPlot(svc) as the facade (CHU-95).
	fxctx.onEveryoneDead = () => runGUIScript("GUIWORLD", "DeathWindowPlot");
	// fx_play_movie (FXOpcodes.cpp:5010) — upstream plays the effect's Resource through the
	// Interface movie player. The seam was supplied to the GUIScript façade and to Game, never to
	// the effect context, so opcode 0x98 did nothing at all (rule 12: named, not silent).
	fxctx.playMovie = (ref, flags) => playGameMovie(ref, flags);
	// PST's fx_move_view (PSTOpcodes) calls core's viewport mover; the GameControl services
	// already had setMoveViewPort, the effect context did not.
	fxctx.setMoveViewPort = (p, speed, center) => timer.setMoveViewPort(p, speed, center);
	// fx_display_string's IsVariable branch (FXOpcodes.cpp:4553–4557) reads the string block's
	// sound ref — `core->strings->GetStringBlock(str)` — and plays it; without this seam a
	// variable "you hear a voice" effect logged and stayed silent (mrttaunt.src).
	fxctx.getStringBlock = (strref) =>
		tlkImporter?.getStringBlock(strref, STRING_FLAGS.RESOLVE_TAGS) ?? null;
	// GemRB runs EVERY effect plugin's initializer for every game: the descriptors
	// land in the one sorted `effectnames` table and the names bind to opcode
	// numbers only when the game's effects.ids carries them
	// (EffectQueue.cpp:34–48, Globals::Init :108–118). So IWDOpcodes and
	// PSTOpcodes join the same list unconditionally — their names are inert on
	// BG2:EE precisely because its effects.ids has none of them.
	// r1650 W10-OPC-5: PSTOpcodes was exported but never registered, so every
	// PST-only effect (bless/curse/embalm/…) resolved to "no handler".
	// r1708 (V12-7): IWDOpcodes and PSTOpcodes reach GemRB core through ctx seams, and both
	// builders copy fxctx at registration. r1456 put the IWD seams on fxServices (the
	// per-queue EffectQueue services), which the handlers never see, so every one of them
	// fell back to its `() => 0/null/{}` stub. Hand over fxServices' canonical
	// implementations for every key fxctx lacks, then add the PST-only seams. Each line
	// names the call the oracle makes.
	for (const key of [
		"createEffect", // EffectQueue::CreateEffect(EffectRef, …) (EffectQueue.cpp:307–330)
		"createEffectCopy", // EffectQueue::CreateEffectCopy (:369–379)
		"createUnsummonEffect", // EffectQueue::CreateUnsummonEffect (:572–590)
		"checkIWDTargeting", // EffectQueue::CheckIWDTargeting
		"getGame", // core->GetGame()
		"getGameTime", // core->GetGame()->GameTime
		"defaultTicksPerSec", // core->Time.defaultTicksPerSec
		"roundSec", // core->Time.round_sec
		"turnSec", // core->Time.turn_sec
		"useAsLibrary", // core->UseAsLibrary
		"loadTable", // gamedata->LoadTable
		"getSpell", // gamedata->GetSpell
		"freeSpell", // gamedata->FreeSpell (balanced AreaEffect lookup)
		"getSpellDistance", // GetSpellDistance (GSUtils.cpp)
		"seeCore", // SeeCore (GSUtils.cpp)
		"getDictionaryValue", // core->GetDictionary().Get
		"setDictionaryValue", // core->GetDictionary().Set
		"makeQueue", // EffectQueue construction for GetEffectBlock
		"applyEffectQueue", // core->ApplyEffectQueue
		"displayRollStringName", // displaymsg->DisplayRollStringName
		// SpellTables::Get() (Spell.cpp:28–68) — the builder-level ctx of both opcode plugins feeds
		// `Spell.getEffectBlock` too (fx_area_effect, fx_projectile_use_effect_list), so the same
		// three seams go to the handlers' own default bag (wave-17 S4-02).
		"pstflags", // core->HasFeature(PST_STATE_FLAGS)
		"spellfocus", // SpellTables::spellfocus (splfocus.2da)
		"spldurat", // AdjustPSTDurations' spldurat.2da row
		// wave-18 W18-S1-01/-02: both names existed only on fxServices, so the handlers'
		// `ctx.x?.()` reads fell through. FXOpcodes.cpp:7953–7957 GetGameControl (op 0x133's
		// SetTracker limb) and Interface.cpp:4141–4146 GetListFrom2DA (IWD2 op 421's
		// projectile-immunity loop).
		"getGameControl", // core->GetGameControl()
		"getListFrom2DA", // core->GetListFrom2DA(resref)
		"getEffect", // core->GetEffect(ref, level, pos) — FXOpcodes.cpp's three sub-effect reads
	]) {
		if (fxctx[key] === undefined) {
			if (fxServices[key] === undefined) {
				Log(LogLevel.ERROR, "Boot", "effect ctx seam {} has no fxServices implementation", key);
				continue;
			}
			fxctx[key] = fxServices[key];
		}
	}
	const fxWindowManager = () => {
		const wm = guiHooks.windowManager ?? null;
		if (!wm) Log(LogLevel.WARNING, "PSTOpcodes", "FadeColor: no WindowManager attached yet");
		return wm;
	};
	// SetVariable (GSUtils.cpp:1787) through the script runtime's variable store.
	fxctx.setVariable = (target, name, value, context) => {
		const variables = script?.runtime?.variables;
		if (!variables) {
			Log(LogLevel.ERROR, "PSTOpcodes", "SetVariable {}: no script runtime", name);
			return;
		}
		variables.setVariable(target, name, value, context);
	};
	// gamedata->GetScriptedAnimation / GetVEFObject (GameData.cpp:239–280)
	fxctx.getScriptedAnimation = (ref, doublehint) => gameData.getScriptedAnimation(ref, doublehint);
	fxctx.getVEFObject = (ref, doublehint) => gameData.getVEFObject(ref, doublehint);
	fxctx.randWord = () => RAND(0, 0xfffe); // RAND<ieWord>() (RNG.h:70, PSTOpcodes.cpp:300)
	fxctx.hourSec = timeStruct.hour_sec; // core->Time.hour_sec
	// core->GetWindowManager()->FadeColor (PSTOpcodes.cpp:383, 474, 494, 544)
	fxctx.getFadeColor = () => fxWindowManager()?.fadeColor ?? null;
	fxctx.setFadeColor = (color) => {
		const wm = fxWindowManager();
		if (wm) wm.fadeColor = color;
	};
	fxctx.addFadeColor = (step) => {
		const wm = fxWindowManager();
		if (wm) wm.fadeColor = wm.fadeColor.add(step); // Color::operator+=
	};
	// core->timer.SetFadeToColor / SetFadeFromColor (GlobalTimer.cpp:234–258)
	fxctx.setFadeToColor = (count, factor = 1) => timer.setFadeToColor(count, factor);
	fxctx.setFadeFromColor = (count, factor = 1) => timer.setFadeFromColor(count, factor);
	// core->GetAudioPlayback().Play(ref, AudioPreset::ScreenAction, SFXChannel::Hits)
	// (Interface.cpp:1330; the preset is AudioSettings.cpp:87)
	fxctx.playScreenAction = (ref) => {
		if (!audioPlaybackRef) {
			Log(LogLevel.WARNING, "PSTOpcodes", "ScreenAction sound {}: no audio playback", ref);
			return;
		}
		audioPlaybackRef.playPreset(ref, AudioPreset.SCREEN_ACTION, SFXChannel.HITS);
	};
	// Globals::Init runs EVERY effect plugin's initializer once the whole context is ready
	// (EffectQueue.cpp:34–48, Globals::Init :108–118) — and both builders *copy* the bag they
	// are handed (`FXOpcodes/handlers.js:5837` `const c = { …stubs, ...ctx }`), so registering
	// a plugin before a seam is filled leaves that plugin holding an object that never learns
	// the name. r2201 filled `getGameControl`/`getListFrom2DA`/`getEffect` 15 lines *after*
	// `buildFxOpcodes(fxctx)` had already snapshotted it, so opcode 0x133 Reveal:Tracks still
	// never called SetTracker (wave 19 W19-S1-01). The FX plugin is therefore registered here,
	// with the IWD/PST ones that were always built after the fill, not beside its own setup.
	registry.registerOpcodes(buildFxOpcodes(fxctx));
	registry.registerOpcodes(buildIwdOpcodes(fxctx));
	registry.registerOpcodes(buildPstOpcodes(fxctx));
	const effectsIds = cache.peekIds("effects");
	// Globals::Init (EffectQueue.cpp:83) loads `efftext` itself —
	// `AutoTable efftextTable = gamedata->LoadTable("efftext")` — and stamps each bound
	// opcode's Strref from it (:108–118). Without the table every EffectDesc keeps
	// ieStrRef::INVALID (makeEffectDesc) and applyEffect's displayStringName
	// (EffectQueue.js:1247) hits DisplayMessage.cpp:345's INVALID early-return, so the
	// "effect applied" feedback line never printed for any opcode (wave 17 W17-S4-01).
	// Upstream is silent when the table is absent (`if (!efftextTable) continue;`); the
	// log is a marked port addition (rule 12).
	const efftext = gameData.loadTable("efftext", true);
	if (!efftext) {
		Log(
			LogLevel.WARNING,
			"EffectQueue",
			"efftext.2da not found — effect feedback strings will stay INVALID (EffectQueue.cpp:83)",
		);
	}
	if (effectsIds) registry.init(effectsIds.valueToSymbol, { hasFeature: hf, efftext });

	// --- script runtime (InitializeIEScript, GameScript.cpp:1736–1801) ---
	// Actions/triggers/objects dispatch from the game's IDS tables; the host commands
	// actors via runtime.generateActionDirect("Attack", target) → addAction.
	let script = null;
	try {
		script = initializeIEScript({
			// gemact/gemtrig go through the search-path law (game table wins whole).
			loadSymbol: (name) =>
				loadScriptSymbolTable(
					name,
					cache.peekIds(name),
					UNHARDCODED_SHARED,
					parseIds,
					cache.peekIds("action"),
				),
			loadTable: (ref) => gameData.loadTable(ref, true),
			game,
			// core->TLKEncoding (Interface.h:363) — canonical struct from LoadEncoding
			tlkEncoding: getTLKEncoding(),
			hasFeature: hf,
			// runtime.log(level, msg, owner?) — GameScript is the upstream owner
			// (GameScript.cpp `Log(WARNING, "GameScript", …)`); DialogHandler passes its own.
			log: (level, msg, owner = "GameScript") =>
				logTo(logger, parseLogLevel(level, LOG_LEVEL.MESSAGE), owner, msg),
			runtimeOptions: {
				tokenDictionary, // core->GetTokenDictionary(): one map for scripts, dialog and engine
				getMilliseconds,
				timeStruct,
				onDebugEvent: emitDebugEvent,
				setCutSceneMode: (mode) =>
					interfaceSetCutSceneMode(mode, {
						gameControl: coreGameControl,
						runGUI: (m, f) => runGUIScript(m, f),
						game: gameRef.game, // CS_HIDEGUI (Interface.cpp:1846–1848)
					}), // Interface.cpp:2440–2453
				inCutSceneMode: () => gameControl.inCutSceneMode(),
				setCutSceneRunner: (actor) => interfaceSetCutSceneRunner(actor), // Interface.cpp:2434–2437
				// Interface::SetNextScript (Interface.cpp:4236–4240): QuitGame/DemoEnd
				// (Actions.cpp:4947, 4930) set the next GUIScript module. Only the
				// GUIScript service had it, so the actions were silent no-ops.
				setNextScript: (name) => interfaceSetNextScript(name),
				// Debug::SetDebugMode (Debug.cpp:18–22) for the Debug action
				// (Actions.cpp:3826) — the module-global bit word, op defaults to SET.
				setDebugMode: (mode) => setDebugMode(mode),
				// NIDSpecial2 (Actions.cpp:2308): the worldmap travel hack hands the edge
				// direction to the GUIScript — RunFunction("GUIMA", "OpenTravelWindow", d).
				// GUIMA is registered (w8 V1) and its openTravelWindow(travel, svc) takes the
				// facade explicitly, so pass the FULL one — dialogGuiSvc() has no loadWindow,
				// and GUIMAP's map window could never open (w9-UI-5).
				openTravelWindow: (direction) =>
					runGUIScript("GUIMA", "OpenTravelWindow", direction, guiScriptSvc()),
				// Interface::GetBeastsINI (Interface.h:467–470) for IncrementKillStat
				// (Actions.cpp:7414–7430) — the getter existed but the runtime option
				// it reads (`beastsINI`) was never set, so the action was a no-op.
				beastsINI: () => getBeastsIni(),
				// core->PlayMovie for StartMovie and the credits (Actions.cpp:3675, :4911,
				// :4919): the seam Game already uses. The actions read it with `?.` and it was
				// never set, so no scripted movie played (CHU-96).
				playMovie: (ref) => playGameMovie(ref),
				getCutSceneRunner: () => interfaceGetCutSceneRunner(),
				displayString: displayScriptString,
				// StartSong (Actions.cpp:1861–1878): core->GetMusicPlaylist / the manager's
				// SwitchPlayList / core->DisableMusicPlaylist (Interface.cpp:988–999, 1109).
				getMusicPlaylist: (idx) => getMusicPlaylist(idx),
				disableMusicPlaylist: (idx) => disableMusicPlaylist(idx),
				switchPlayList: (name, hard) => getMusicMgr()?.switchPlayList?.(name, hard) ?? -1,
				getCurrentContainer,
				setCurrentContainer,
				// CacheScript (GameScript.cpp:1816–1857) reads the requested class synchronously.
				readScriptStream: (name, type) => {
					const bytes = cache.peekBcs(name, type);
					return bytes ? new MemoryStream(name, bytes) : null;
				},
			},
		});
	} catch (err) {
		logger.warning("Boot", "script runtime unavailable: {}", err?.message ?? err);
	}

	/**
	 * Interface::UpdateWorldMap's plugin seam (Interface.cpp:2629–2657): WMPImporter's stream
	 * and manager. One home for the script runtime and the GUI-script binding (GUIScript.cpp:
	 * 2810–2825) — the binding used to reach the law with an empty bag (wave 18 W18-S5-03).
	 */
	/** Port addition (rule 25; CAMPAIGN-1): the campaign of CAMPAIGN.2DA that is played, or null for the game's own. */
	let campaign = null;
	/** The master script and the world maps to go back to when the campaign is left. */
	let homeCampaign = null;
	/** Take the tables, the master script and the world map of a campaign; "" or an unknown name leaves it. */
	const enterCampaign = (name) => {
		const next = readCampaign(gameData.loadTable("campaign", true), name);
		if (!next && !campaign) return false;
		if (!campaign) homeCampaign = { script: getGlobalScript(), maps: [...getWorldMapNames()] };
		campaign = next;
		cache.campaignTables = next?.tables ?? null;
		setGlobalScript(next?.script ?? homeCampaign.script);
		setWorldMapNames(...(next ? [next.worldMap] : homeCampaign.maps));
		logger.message("Boot", "campaign: {}", next?.name ?? "the game's own");
		return Boolean(next);
	};
	const readWorldMapNow = ([worldmap]) => {
		const bytes = scheduler.getBytesSync(worldmap, extToType("wmp"));
		if (!bytes) return null;
		try {
			return readCampaignWorldMap(bytes, worldmap);
		} catch (error) {
			Log(LogLevel.ERROR, "Core", "Could not load world map {}: {}", worldmap, error.message);
			return null;
		}
	};
	/**
	 * MoveToCampaign: the running game goes on in another campaign, from the place where that one starts. No script moves
	 * the party: "reinitializes … starting area" is the action's own work (IESDP, action 372).
	 */
	const moveToCampaign = (name) => {
		if (!enterCampaign(name)) return false;
		gameRef.game.currentCampaign = campaign.name;
		gameRef.game.readCampaignTables();
		updateMasterScript({ game: gameRef.game, loadWorldMap: readWorldMapNow });
		gameRef.game.moveToStart();
		return true;
	};
	const updateWorldMapSeam = (wmResRef) => {
		let parsed = null;
		const ref = String(wmResRef);
		interfaceUpdateWorldMap(ref, {
			getResourceStream: (r) => scheduler.getBytesSync(String(r).toUpperCase(), extToType("wmp")),
			makeWorldMapMgr: () => ({
				open: (bytes) => {
					if (!bytes) return false;
					try {
						parsed = readCampaignWorldMap(bytes, ref);
					} catch {
						parsed = null;
						logTo(logger, LOG_LEVEL.ERROR, "Core", `WMP parse failed for ${ref}`); // rule 12 (upstream silent inside Open)
					}
					return parsed !== null;
				},
				getWorldMapArray: () => parsed,
			}),
			areaStatusServices: { hasFeature: hf },
		});
	};

	if (script) {
		actorServices.scriptRuntime = script.runtime;
		// the global GenerateAction/GenerateActionDirect (GameScript.cpp) actors call directly
		actorServices.generateAction = (text) => script.textCompiler.generateAction(text);
		actorServices.generateActionDirect = (text, target) =>
			script.textCompiler.generateActionDirect(text, target);
		// runtime.gameControl backs the Lock/UnlockScroll, MoveViewPoint centering,
		// Formation, ZoomLock, PauseGame… actions (they no-op without it).
		script.runtime.gameControl = gameControl;
		// Actions.cpp:5744 — resolve core->GetWindowManager at invocation time.
		script.runtime.getWindowManager = getWindowManager;
		// Script-runtime message seams. The actions talk to displaymsg exactly as upstream does
		// (`displaymsg->DisplayConstantString…`, Actions.cpp/GSUtils.cpp), so the runtime only
		// exposes the message object itself: `rt.displaymsg = displaymsg` is set further down.
		// The old per-method transposition here (idx) / (idx, actor) / (idx, value) hand-formatted
		// what DisplayMessage already owns — no colour, no speaker name, no FT_* gate — and hid
		// the fact that the call sites were dropping upstream's arguments (r1475).
		const rt = script.runtime;
		rt.hasFeedback = () => true; // the harness wants all feedback types (same as actor services)
		rt.displayStringCore = (target, strref, flags) => displayScriptString(target, strref, flags);
		rt.playDefaultSound = playDefaultSoundIdx;
		rt.displayStringCoreVC = displayStringCoreVC;
		rt.setTokenAsString = (name, value) => rt.tokenDictionary.set(name, String(value)); // Interface::SetTokenAsString
		// Interface::SetCurrentStore/GetCurrentStore/CloseCurrentStore (Interface.cpp) and the
		// EF_OPENSTORE event flag: the engine tracks which store a script opened; the host
		// presents it (barter window) via eng.onStoreOpen. Interface::CurrentStore is now
		// the canonical store in core/Interface.js (:3504–3539 law).
		script.runtime.getCurrentStore = () => interfaceGetCurrentStore();
		script.runtime.closeCurrentStore = () => {
			interfaceCloseCurrentStore({ saveStore: (s) => gameData.saveStore(s) }); // :3510–3515 saves it
			storeEvents.onClose?.();
		};
		// core->CanMoveItem (Interface.cpp:3630): PickUpItem read an unset hook and never picked up
		script.runtime.canMoveItem = (item) =>
			canMoveItem(item, { hasFeature: hf, goldResRef: gameData.GoldResRef });
		script.runtime.setCurrentStore = (ref, owner) => {
			logTo(logger, LOG_LEVEL.MESSAGE, "Store", `StartStore ${ref}`, { store: ref, owner });
			return interfaceSetCurrentStore(ref, owner, {
				gamedata: gameData,
				game: { getSelectedPCSingle: () => gameRef.game?.getSelectedPCSingle()?.InParty ?? 0 },
			});
		};
		// Interface::SetEventFlag (Interface.h:722) — always the engine flag. The
		// port used to divert EF_OPENSTORE to the host subscription before the flag was
		// set, so Interface::HandleEvents never ran GUISTORE.OpenStoreWindow (w9-UI-4);
		// the host's barter pane now observes the engine's own dispatch (see
		// handleEventsLoop below), exactly as a host projects any engine window.
		script.runtime.setEventFlag = (flag) => setEventFlag(flag);
		// actors raise EF_PORTRAIT/EF_ACTION from their PCFs (core->SetEventFlag)
		actorServices.setEventFlag = (flag) => script.runtime.setEventFlag(flag);
		// CheckVariable (GSUtils.cpp:1880–1895) for the two hardcoded PST laws in
		// Actor.cpp:3308–3311 (Morte_Taunt save malus) and :7343–7346 (Dead_Truce AC).
		// Both call it with a **null** sender and the GLOBAL scope, so the variable
		// store is the game's; an unset variable reads as 0, a missing runtime as null
		// (GSUtils' "invalid scope" answer). The seam was never wired, so both laws were
		// silently dead (r1702 S2).
		actorServices.checkVariable = (sender, name, context = "") =>
			script?.runtime?.variables?.checkVariable(sender, name, context) ?? null;
		// GameScript::PartyHasItem (Triggers.cpp:1222–1236) — Actor.cpp:7351 asks the
		// same question for the PST Shadow-Mark AC bonus; one implementation, shared
		// with the trigger table below (r1702 S2).
		actorServices.partyHasItem = (resref, flags = 0) =>
			partyHasItemCore(
				game,
				resref,
				flags,
				(actor) => actor?.services?.gameData ?? actorServices.gameData,
			);
		// pcf_reputation calls GameScript::RemoveRangerHood/RemovePaladinHood(actor, nullptr)
		// directly (Actor.cpp:926–930)
		const actionHandler = (name) => actionLinksBatch.find((link) => link[0] === name)?.[1];
		actorServices.removeRangerHood = (actor) =>
			actionHandler("removerangerhood")?.(actor, null, script.runtime);
		actorServices.removePaladinHood = (actor) =>
			actionHandler("removepaladinhood")?.(actor, null, script.runtime);
		// Game::LeaveParty hands critical items to the protagonist through MoveItemCore
		game.services.moveItemCore = (sender, target, resref, flags, setflag) =>
			moveItemCore(sender, target, resref, flags, setflag, 0, script.runtime);
		// Interface seams the action/trigger tables read off the runtime (all were
		// unset, so ApplySpell*, ReallyForce-style effects, worldmap flag actions
		// and GetCalendarDay were silent no-ops).
		// ActionLinks passes the C++ (PauseState, PF_* bits); PF_QUIET = 1, PF_FORCED = 2
		script.runtime.setPause = (state, flags = 0) =>
			setPauseImpl(state === 1 /* PauseState::On */, {
				quiet: Boolean(flags & 1),
				forced: Boolean(flags & 2),
			});
		// core->GetString for the actions that keep a text: SetToken, DisplayStringHeadNoLog, SaveGame, the
		// kill tokens (Actions.cpp:3284, 1745, 6205, 7792). Unset, each of them wrote an empty one (RTSTRING-1).
		script.runtime.getString = (strref, flags) => getString(strref, flags);
		script.runtime.roll = interfaceRoll; // core->Roll (Interface.cpp:2255–2270, canonical)
		script.runtime.dictionary = dictionary; // core->GetDictionary() (Zoom Lock, QuitGame…)
		script.runtime.applySpell = interfaceApplySpell; // core->ApplySpell (Interface.cpp:3646–3658, canonical)
		script.runtime.applyEffect = (fx, actor, caster) =>
			interfaceApplyEffect(fx, actor, caster, { createQueue: () => new EffectQueue(fxServices) }); // Interface.cpp:3677–3686 canonical
		script.runtime.getEffect = (ref, level, p) =>
			interfaceGetEffect(String(ref), level, p ?? new Point(), { gamedata: gameData }); // Interface.cpp:3719–3734 canonical
		script.runtime.applySpellPoint = interfaceApplySpellPoint; // Interface.cpp:3660–3672, canonical
		// Interface::UpdateWorldMap (Interface.cpp:2629–2655): SetWorldmap swaps in a new WMP and
		// carries over the status of every area the old map knew. It was an unset hook
		script.runtime.displaymsg = displaymsg; // the engine's displaymsg-> for script actions
		// PlaySound/PlaySoundPoint/PlaySoundNotRanged/SpellCastEffect voice (Actions.cpp:1933–1955,
		// 7444) read core->GetAudioPlayback() and core->GetAudioSettings(): the engine audio objects
		// carry the preset/channel/spatial law (Playback.cpp:61–92), so the actions pick the preset
		// and channel themselves instead of a transposed playSound(sender, ref, third) seam.
		script.runtime.audioPlayback = audioPlaybackRef;
		script.runtime.audioSettings = audioSettings;
		// Interface::HasFeedback (Interface.cpp:3045–3048) reads the canonical
		// FeedbackLevel store (Interface.h:704); Actor::UpdateActorConfig
		// (Actor.cpp:1577–1578) sets it from "Effect Text Level". Seed it now that the
		// dictionary exists — unhardcoded defaults ship 126; the early all-pass
		// defaults above cover boot-time calls before this point.
		setFeedbackLevel(dictionary.get("Effect Text Level") ?? 0);
		actorServices.hasFeedback = hasFeedback;
		displaymsg.services.hasFeedback = hasFeedback;
		script.runtime.hasFeedback = hasFeedback;
		script.runtime.updateWorldMap = updateWorldMapSeam;
		script.runtime.moveToCampaign = moveToCampaign;
		// core->DitherSprites: the script actions write the same flag the maps read
		Object.defineProperty(script.runtime, "ditherSprites", {
			configurable: true,
			get: () => coreFlags.DitherSprites,
			set: (v) => {
				coreFlags.DitherSprites = Boolean(v);
			},
		});
		// core->GetWorldMap() (Interface.cpp:1294–1297): the map holding the current area
		Object.defineProperty(script.runtime, "worldmap", {
			configurable: true,
			get: () => getCurrentWorldMap(game),
		});
		// Interface::calendar (Interface.cpp:2524, Calendar.cpp:14–30), over months.2da
		script.runtime.calendar = makeCalendar();
		game.services.scriptRuntime = script.runtime;
		// Game.cpp:69–72 installs Interface::GlobalScript (canonical store in
		// Interface.js; default BALDUR, Interface.h:372). Runtime construction needs
		// the Game first, so this injected boot defers it until the runtime exists.
		setGlobalScript(config.globalScript ?? "BALDUR");
		// The Game ctor arms the master script itself — `SetScript(core->GlobalScript, 0)`
		// (Game.cpp:69–72), scratch 0 = SCR_OVERRIDE. Interface::UpdateMasterScript
		// (Interface.cpp:2658) is NOT a boot step: its only caller upstream is
		// GemRB_SetMasterScript (GUIScript.cpp:1504–1514), i.e. the Start.py campaign
		// hand-off, which boot wires separately (`setMasterScript` → loadWorldMap reads the
		// WMP from the resource manager). Calling it here reloaded nothing and logged a
		// misleading "worldmap pair" warning at every boot.
		game.setScript?.(getGlobalScript(), SCR.OVERRIDE);
		// The two Interface stores a re-constructed Game re-reads: `UpdateMasterScript`'s script
		// (Game.cpp:69–72) and the difficulty dictionary entry (Actor.cpp:1603–1604). Both are
		// services so `Game#reset` reaches the live stores, not a snapshot (R15-1/2, r2105).
		game.services.getMasterScript = () => getGlobalScript();
		game.services.getDifficulty = () => dictionary.get("Difficulty Level") ?? 0;
		// The first Game was constructed before the service existed, so it still held 0.
		game.difficulty = Number(game.services.getDifficulty());
		// Actions.cpp:851–855: instantiate the named BCS for its sender and run
		// EvaluateAllBlocks; dispose releases CacheScript's reference.
		script.runtime.startCutScene = (ref, sender, testConditions) => {
			const scene = script.runtime.createScript(ref, sender, 0);
			if (!scene.script) logger.error("Script", "Cutscene {} is not loaded", ref);
			else scene.evaluateAllBlocks(Boolean(testConditions));
			scene.dispose();
		};
	}

	// --- dialog (DialogHandler + the Interface.cpp:1920–1960 GUI-behaviour pump) ---
	// Presentation crosses the emit seam as events; the host projects them to its
	// host dialog panel (the interim GUI — the real CHU dialog window is a later
	// milestone). The GUI-script callbacks upstream (DialogStarted/NextDialogState/
	// Open*MessageWindow) become {type:"continue"|"end"} events here.
	const dialogEvents = { onEvent: null };
	const storeEvents = { onOpen: null, onClose: null };
	// core->GetDictionary(): one dictionary for the GUI, dialog and script actions
	const dialogDictionary = dictionary;
	// Controls bind to the same store through the port seam (Control.cpp:179's
	// core->GetDictionary); the host also exposes it as eng.dictionary.
	setGuiDictionary(dictionary);
	if (script) {
		dialogHandler = new DialogHandler({
			game,
			gameControl,
			runtime: script.runtime,
			loadDialog: (ref) => {
				const rec = cache.peekDlg(ref);
				if (!rec) return null;
				// DialogHandler.cpp:55–66 — the importer's `Open` failing leaves `GetDialog()`
				// null, so InitDialog logs "Cannot start dialog" and returns false. The port's
				// importer throws BinaryFormatError instead, and nothing caught it: a corrupt or
				// 0-byte DLG propagated out of the StartDialog action, skipping its
				// `releaseCurrentAction()` and leaving the speaker's blocking dialog action
				// queued (LANEA-F1, r2108).
				try {
					return importDialog(rec, script.runtime);
				} catch (e) {
					logger.error(
						"DialogHandler",
						"dialog {} cannot be imported: {}",
						ref,
						e?.message ?? String(e),
					);
					return null;
				}
			},
			loadTable: (ref) => gameData.loadTable(ref, true),
			dictionary: dialogDictionary,
			emit: (ev) => {
				logDialogEvent(logger, ev, dialogHandler);
				dialogEvents.onEvent?.(ev);
			},
			setCircleSize: (actor) => actor?.setCircleSize?.(),
			// Interface::ToggleViewsEnabled (Interface.cpp:1854–1858) — DialogHandler
			// disables/enables the NOT_DLG group around a dialogue
			// (DialogHandler.cpp:112,166); the views live on the host's WindowManager,
			// reached through the engine's own alias law (GUIScriptInterface.cpp:45–57).
			toggleViewsEnabled: (enabled, group) => toggleViewsEnabled(enabled, group),
			setCutSceneMode: (mode) =>
				interfaceSetCutSceneMode(mode, {
					gameControl: coreGameControl,
					runGUI: (m, f) => runGUIScript(m, f),
					game: gameRef.game, // CS_HIDEGUI (Interface.cpp:1846–1848)
				}), // Interface.cpp:2440–2453
			// DialogHandler.cpp:173 — EndDialog raises EF_PORTRAIT via
			// core->SetEventFlag; the host refreshes the portrait off the "ended"
			// emit, so log the drop here (rule 12) instead of a silent no-op.
			setEventFlag: (flag) => {
				if (flag === EventFlags.PORTRAIT) {
					// CHU-89: was the undefined `.EF_PORTRAIT`
					logTo(
						logger,
						LOG_LEVEL.DEBUG,
						"Dialog",
						"EF_PORTRAIT dropped (host portrait refresh rides the ended emit)",
					);
				}
			},
			// displaymsg->GetSpeakerColor for DialogHandler.cpp:457
			getSpeakerColor: (speaker) => displaymsg.getSpeakerColor(speaker)?.color ?? null,
			// Interface::GetMessageTextArea (Interface.cpp:3034–3036): the MsgSys alias
			// registered by MessageWindow.OnLoad (MessageWindow.py:34).
			getMessageTextArea: () => getScriptingView("MsgSys", 0),
			displayStringNameRef: (strRef, color, speaker, flags) =>
				displaymsg.displayStringNameRef(strRef, color, speaker, flags),
			getString: (strRef, flags) => getString(strRef, flags),
			// DialogHandler.cpp:167 runs GUIWORLD.DialogEnded; the pump below runs
			// the rest (Interface.cpp:1929–1960).
			runGUIScript: (moduleName, fnName, ...args) => runGUIScript(moduleName, fnName, ...args),
		});
		script.runtime.dialogHandler = dialogHandler;
	}

	// TLKImporter (TLKImporter.cpp:24–452): <TOKEN> resolution over the live game state.
	// Built last: it reads gender.2da, the dialog speaker, the party, the calendar.
	const auxOptions = { encoding: textEncodingLabel(), combined: enhancedEdition };
	tlkImporter = new TLKImporter({
		// TLKImporter.cpp:83 — the importer's own Open() keeps the dialog.tlk language word,
		// which HasAltTLK() returns (:426–431); parseTlk has already read it in.
		language: tlkLanguage(),
		getEntry: tlkEntry,
		audio: { getAudioSettings, getAudioPlayback, setStrrefHandle },
		auxOptions,
		loadTable: (name, silent) => gameData.loadTable(name, silent),
		hasFeature: hf,
		getSpeaker: () => dialogHandler?.getSpeaker?.() ?? null,
		getGame: () => gameRef.game,
		getFirstSelectedActor: () => gameRef.game?.getFirstSelectedPC?.(false) ?? null,
		getDictionary: (name, def) => dictionary.get(name) ?? def,
		getTokenDictionary: () => tokenDictionary,
		getCalendar: () => script?.runtime?.calendar ?? null,
		dayParts: DAY_PART_STRREFS[gameType] ?? null,
	});
	tlkImporter.probeEndingNewline();

	let auxLoad = 0;
	async function readSaveAux(archive) {
		const [toh, tot] = await Promise.all([
			archive.getBytes("default.toh", compression),
			archive.getBytes("default.tot", compression),
		]);
		if (!toh) return null;
		const override = new TlkOverride(toh, tot, auxOptions);
		// CTlkOverride::Init is a boolean (TlkOverride.cpp:19–48): a save whose TOH/TOT cannot
		// be opened simply has no override table, and Init's own log names the reason. r1705:
		// the constructor used to throw, which aborted the whole load.
		if (!override.initialized) {
			logTo(
				logger,
				LOG_LEVEL.MESSAGE,
				"TLKImporter",
				"Save override table unusable; continuing without it",
			);
			return null;
		}
		return override;
	}

	/**
	 * Interface::LoadGame (Interface.cpp:2600–2616) opens the auxiliary
	 * talk table from the current SAV. The JS host keeps the entries in
	 * memory, using the compressed archive index instead of a cache path.
	 * @param {ReturnType<typeof parseSav> | null} archive
	 */
	async function openSaveAux(archive = null) {
		const request = ++auxLoad;
		const table = archive ? await readSaveAux(archive) : null;
		if (request !== auxLoad) return false;
		tlkImporter.overrideTlk = table;
		return table !== null;
	}

	// --- inventory moves (the GUIScript DropDraggedItem role, GUIScript.cpp) ---
	// Interface::InitItemTypes (Interface.cpp:2681–2706) builds the slot matrix from whatever
	// `itemtype` the ResourceManager resolves. No table fix-up belongs here: GemRB ships
	// `override/bg2ee/itemtype.2da` and mounts it ABOVE the game files
	// (Interface.cpp:347–360), so BG2:EE's own sound-oriented table (TAKESOUND/DROPSOUND/SLOT,
	// 74 rows) is shadowed by GemRB's 39-row slot-bitmask matrix — the row count that becomes
	// ItemTypes. createGameSources mounts those override sets (w10-SVC-6).
	const itemTypeRules = gameData.loadTable("itemtype", true);
	const itemTypes = new ItemTypeTable(itemTypeRules, gameData.loadTable("itemdata", true));
	// Interface::itemTypeTable canonical store (Interface.h)
	setItemTypeTable(itemTypes);
	// core->GetArmorFailure … GetCriticalRange (Interface.cpp:2920–2927) canonical in
	// Interface.js: Actor's spell failure and skill penalties, Inventory's
	// CacheWeaponInfo crit range/multiplier
	for (const fn of [
		"getArmorFailure",
		"getShieldFailure",
		"getArmorPenalty",
		"getShieldPenalty",
		"getCriticalMultiplier",
		"getCriticalRange",
	])
		actorServices[fn] = (itemtype) => itemTypes[fn](itemtype);
	actorServices.canUseItemType = (slottype, item, actor, feedback, equipped, say) =>
		interfaceCanUseItemType(slottype, item, actor, feedback, equipped, say);
	// Interface::CheckItemType (Interface.cpp:3024–3027) for Inventory's bag and weapon tests
	actorServices.checkItemType = (item, slotType) => interfaceCheckItemType(item, slotType);
	/**
	 * Inventory slot layout derived from slottype.2da (Interface::InitSlotTypes), so hosts never
	 * hardcode CRE slot numbers: single slots by type, groups in table order.
	 */
	const slotLayout = () => {
		const slots = gameRef.game?.slotTable?.slots ?? [];
		const of = (type) => slots.flatMap((s, i) => (s.type === type ? [i] : []));
		const first = (type) => of(type)[0] ?? -1;
		const effect = (e) => slots.flatMap((s, i) => (s.effects === e ? [i] : []));
		return {
			helm: first(SLOT.HELM),
			armor: first(SLOT.ARMOUR),
			shield: Inventory.getShieldSlotStatic?.() ?? -1,
			gloves: first(SLOT.GLOVE),
			rings: of(SLOT.RING),
			amulet: first(SLOT.AMULET),
			belt: first(SLOT.BELT),
			boots: first(SLOT.BOOT),
			cloak: first(SLOT.CLOAK),
			weapons: effect(SLOT_EFFECT.MELEE),
			quiver: of(SLOT.QUIVER),
			quick: of(SLOT.ITEM),
			backpack: slots.flatMap((s, i) => (s.type === 0xffffffff ? [i] : [])),
			magic: Inventory.getMagicSlot?.() ?? -1,
			fist: Inventory.getFistSlot?.() ?? -1,
		};
	};

	/**
	 * Move an inventory item between slots with GemRB's rules: slot type + usability
	 * (CanUseItemType), hand-slot exclusions (WhyCantEquip via AddSlotItem), stack merging,
	 * and a swap when the destination is occupied. Nothing changes on failure.
	 * `count` moves only part of a stack. @returns {{ok: boolean, hc?: number}} hc = reason when refused
	 */
	function moveInventoryItem(pc, from, to, count = 0) {
		const inv = pc.inventory;
		const src = inv.getSlotItem(from);
		if (!src || from === to) return { ok: false };
		const itm = gameData.getItem(src.ItemResRef.toUpperCase(), true);
		if (!itm) return { ok: false };
		let why;
		const say = (hc) => {
			why ??= hc;
		};
		const slotType = gameRef.game?.slotTable?.slots[to]?.type ?? 0;
		if (!itemTypes.canUseItemType(slotType, itm, pc, true, false, say))
			return { ok: false, hc: why };
		// a swap must also be legal in the slot the displaced item lands in
		const dst = inv.getSlotItem(to);
		if (dst) {
			const other = gameData.getItem(dst.ItemResRef.toUpperCase(), true);
			const backType = gameRef.game?.slotTable?.slots[from]?.type ?? 0;
			if (other && !itemTypes.canUseItemType(backType, other, pc, true, true, say))
				return { ok: false, hc: why };
		}
		// a partial count splits the stack (Inventory::RemoveItem(slot, count)); the rest stays
		const partial = count > 0 && src.Flags & IE_INV_ITEM.STACKED && count < src.Usages[0];
		const taken = inv.removeItem(from, count);
		const dstBefore = inv.getSlotItem(to);
		const res = inv.addSlotItem(taken, to);
		if (res === ASI.SUCCESS || res === ASI.SWAPPED) return { ok: true };
		if (res === ASI.PARTIAL) {
			inv.addSlotItem(taken, from); // the remainder of a merged stack goes back
			return { ok: true };
		}
		if (!dstBefore) why ??= inv.whyCantEquip(to, taken.Flags & IE_INV_ITEM.TWOHANDED, false);
		if (dstBefore && !partial) {
			// occupied and not mergeable: swap
			const displaced = inv.removeItem(to);
			if (inv.addSlotItem(taken, to) === ASI.SUCCESS) {
				if (inv.addSlotItem(displaced, from) === ASI.SUCCESS) return { ok: true };
				inv.removeItem(to);
			}
			inv.addSlotItem(displaced, to);
		}
		inv.addSlotItem(taken, from); // restore
		return { ok: false, hc: why === HCStrings.count ? undefined : why };
	}

	/** GameCheck.py:13–78 game-family flags as plain svc fields, derived through the
	 * ported GameCheck functions over one probe so the two ways the scripts read them
	 * (function over `svc.gameType` vs field) cannot disagree. The probe's `getVar` is
	 * the raw dictionary getter: GemRB.GetVar returns None for unset variables, and
	 * GameCheck.IsTOB (:65–66) compares `GetVar("oldgame") == 0` — mapping None to 0
	 * there would report TOB on a fresh boot (W10-GUISC3-5). Resource probes are
	 * memoized per ref because MWinBG/SetMWSize ask on every redraw. */
	// Bounded like every other memo (rule 21): `MWinBG`/`SetMWSize` probe on every redraw, a
	// long session would otherwise keep one boolean per ref it ever asked about. A dropped
	// entry is re-probed on the next ask — the probe is pure (wave-14 S2-03).
	const guiFamilyProbeCache = new Map();
	const GUI_FAMILY_PROBE_LIMIT = 256;
	const guiFamilyFlagsProbe = () => ({
		gameType,
		getVar: (name) => dictionary.get(name) ?? null,
		hasResource: (ref, type, silent) => {
			const key = `${type ?? ""}:${String(ref).toUpperCase()}`;
			if (!guiFamilyProbeCache.has(key))
				rememberBounded(
					guiFamilyProbeCache,
					key,
					guiHasResource(gameData, ref, type, silent),
					GUI_FAMILY_PROBE_LIMIT,
				);
			return guiFamilyProbeCache.get(key);
		},
	});
	let guiFamilyFlags = null;
	const guiGameFamilyFlags = () => {
		if (guiFamilyFlags) return guiFamilyFlags;
		const probe = guiFamilyFlagsProbe();
		guiFamilyFlags = {
			isPST: isPST(probe),
			isPSTEE: isPSTEE(probe),
			isIWD: isIWD(probe),
			isIWD1: isIWD1(probe),
			isIWD2: isIWD2(probe),
			isHOW: isHOW(probe),
			isBG1: isBG1(probe),
			isBG1OrEE: isBG1OrEE(probe),
			isBG2: isBG2(probe),
			isBG2EE: isBG2EE(probe),
			isBG2OrEE: isBG2OrEE(probe),
			isBGEE: isBGEE(probe),
			isAnyEE: isAnyEE(probe),
			isEE: isAnyEE(probe), // GUICommon's "EE installation" test (GameCheck.py:51–52)
			isGemRBDemo: isGemRBDemo(probe),
			hasHOW: hasHOW(probe),
			hasTOB: hasTOB(probe),
		};
		return guiFamilyFlags;
	};

	/** The GUIScript service object GUIWORLD runs against: the host's window
	 * stack (WindowManager + pack) arrives through guiHooks; scripting aliases
	 * resolve first, exactly like the Python GetView. */
	function dialogGuiSvc() {
		const svc = {
			...(guiHooks.windowServices ?? {}),
			windowManager: guiHooks.windowManager ?? null,
			getView: (name, id = 0) =>
				getScriptingView(name, id) ?? guiHooks.windowServices?.getView?.(name, id) ?? null,
			/** GemRB.GetAreaInfo (GUIScript.cpp:12719–12731) — the current area resref plus
			 * GameControl::GameMousePos (GameControl.cpp:1690–1693) for GUICommon.LocationPressed
			 * (GUICommon.py:73–83, the `Location` keymap row). */
			getAreaInfo: () => {
				const mouse = coreGameControl?.gameMousePos?.() ?? { x: 0, y: 0 };
				return {
					CurrentArea: game.currentArea ?? "",
					PositionX: mouse.x,
					PositionY: mouse.y,
				};
			},
			game,
			gameType,
			getString: (strRef) => getString(strRef, 0),
			dictionary: dialogDictionary,
			updateActionBar: () => guiHooks.updateActionBar?.(),
			// GemRB Python API fields used by GUICommonWindows.UpdateAnimation
			// (GUICommonWindows.py:31–65; GUIScript.cpp GetEquippedQuickSlot
			// :11023–1118, GetSlotItem, GetItem, LoadTable, SetPlayerStat).
			gameGetSelectedPCSingle: () => game?.getSelectedPCSingle?.() ?? null,
			// GameGetPartyGold (GUIScript.cpp:4895–4905) / GameGetFormation (GUIScript.cpp:4949–4971) — the PST
			// bottom HUD prints the gold (pst/MessageWindow.py:109) and seeds the formation picker
			// (pst/GUIWORLD.py:89).
			gameGetPartyGold: () => gameGetPartyGold({ game }),
			gameGetFormation: (which = -1) => gameGetFormation({ game }, which),
			/** GemRB.GetEquippedQuickSlot (GUIScript.cpp:11023–11047): the equipped inventory
			 * slot by default, or — with `noTrans` — its quick-weapon index (0–3). Without
			 * PCStats upstream answers `core->FindSlot(ret)`, and so does the port. */
			getEquippedQuickSlot: (pc, noTrans = 0) => {
				let ret = Number(pc?.inventory?.getEquippedSlot?.() ?? 0);
				const quick = pc?.PCStats?.QuickWeaponSlots ?? null;
				if (!quick) return interfaceFindSlot(ret);
				for (let i = 0; i < 4; i++) {
					if (ret !== quick[i]) continue;
					if (noTrans) return i;
					ret = i + Inventory.getWeaponSlot();
					break;
				}
				return interfaceFindSlot(ret);
			},
			// GemRB.GetSlotItem (GUIScript.cpp:8856–8899) — the index is a slot-TABLE ROW
			// unless `translated` says it is already a slot id (:8870), and the answer is
			// upstream's dict, not the raw CREItem. A global id / party slot resolves through
			// GET_ACTOR_GLOBAL (:123–130); id 0 reads the dragged item. Declared as a method
			// because the Python binding calls it as `svc.GetSlotItem(globalID, slot[, t])`
			// (installPythonBindings' callAlias binds `this` to the facade), and the ported
			// law needs that facade for `getGame()`/`gameData`.
			getSlotItem(globalID, slot, translated = 0) {
				const actor = globalID ? guiActorOf(this, globalID) : null;
				if (globalID && !actor?.inventory) {
					Log(LogLevel.ERROR, "GUIScript", "GetSlotItem: actor not found for {}", globalID);
					return null;
				}
				return guiGetSlotItem(this, actor, slot, Boolean(translated));
			},
			// GemRB.GetItem (GUIScript.cpp:9134–9220) — the scripts get the oracle's **dict**,
			// never the engine's cached Item (`INV-36`, round 39). The engine-side seams
			// (`actorServices.getItem`, the store session's pricing `getItem`) keep the live
			// object: they are C++ callers, not scripts. The facade has no item types of its own, and
			// without them every lookup of an existing item threw (GETITEM-1).
			getItem: (ref) => getItemDict({ gameData, itemTypes }, ref),
			gameData,
			getVar: (name) => Number(dictionary.get(name) ?? 0),
			hasResource: (ref, type, silent) => guiHasResource(gameData, ref, type, silent),
			// GemRB.SetPlayerStat (GUIScript.cpp:6189–6204) → SetCreatureStat (:223–256).
			setPlayerStat: (pc, stat, value, pcf = true) => guiSetCreatureStat(pc, stat, value, pcf, hf),
			// GemRB.GetPlayerStat (GUIScript.cpp:6140–6169) → GetCreatureStat (:201–221);
			// the read half of the pair above, used by the console's `gps` (W10-GUISC-2).
			getPlayerStat: (pc, stat, base = 0) => guiGetPlayerStat(pc, stat, base, hf),
			// GemRB_Roll (GUIScript.cpp:4590–4603) — `core->Roll(dice, size, add)`, dice semantics
			// (not uniform RAND). The PST scripts need it for their own randomness
			// (`pst/PortraitWindow.py:118,124` roll 1d30 / 1d20 to pick a portrait frame).
			roll: interfaceRoll,
			// GemRB.GameGetFirstSelectedPC (GUIScript.cpp:5958) — the console/CC selectors.
			gameGetFirstSelectedPC: () => game.getFirstSelectedPC?.(false) ?? null,
			// Selection/portrait seams the shared window scripts call (W10-GUISC3-5):
			// upstream these are the GemRB module functions GUICommonWindows.py:112–128,
			// 331–348, 306–329, 350–359 reaches for; without them every `svc.x?.()`
			// was a silent no-op whenever no host table was attached (rule 12).
			/** GemRB.GameSelectPC (GUIScript.cpp:5851–5867): id 0 means "the whole
			 * party", a missing PC returns without touching the selection. */
			gameSelectPC: (pcID, select, flags = 0x00 /* SELECT_NORMAL */) => {
				const id = Number(pcID);
				let actor = null;
				if (id > 0) {
					actor = game?.findPC?.(id) ?? null;
					if (!actor) return;
				}
				game?.selectActor?.(actor, Boolean(select), flags);
			},
			/** GemRB.GameSelectPCSingle (GUIScript.cpp:5915–5922) → Game::SelectPCSingle
			 * (Game.cpp:538–548), the single-selection used inside shops/inventory. */
			// The port's GameGetSelectedPCSingle/GameGetFirstSelectedPC hand scripts the actor,
			// so the slot form and the actor both select (as GetPCStats). `Number(actor)` was NaN:
			// GUICommonWindows' selection hand-over (:124, :253) selected nothing (CHU-69).
			gameSelectPCSingle: (selection) => {
				const slot = Number.isInteger(selection) ? selection : selection?.InParty;
				if (!Number.isInteger(slot) || slot < 1) {
					Log(LogLevel.WARNING, "GUIScript", "GameSelectPCSingle: invalid party slot {}", slot);
					return false;
				}
				return game?.selectPCSingle?.(slot) ?? false;
			},
			/** GemRB.GameIsPCSelected (GUIScript.cpp:5885–5896): no PC at that slot is
			 * `false`, otherwise the actor's own selection state. */
			gameIsPCSelected: (slot) => {
				const actor = game?.findPC?.(Number(slot)) ?? null;
				return actor ? Boolean(actor.isSelected?.()) : false;
			},
			/** GemRB.ActOnPC (GUIScript.cpp:6031–6045) — a portrait press with a target
			 * mode armed acts on that PC instead of selecting (GameControl::PerformActionOn,
			 * GameControl.cpp:2585–2681). */
			actOnPC: (partyID) => {
				const actor = game?.findPC?.(Number(partyID)) ?? null;
				if (!actor) return;
				if (!coreGameControl) {
					Log(LogLevel.ERROR, "GUIScript", "ActOnPC: no game control");
					return;
				}
				coreGameControl.performActionOn(actor);
			},
			/** GemRB.GameControlSetScreenFlags (GUIScript.cpp:3165–3172) →
			 * GameControl::SetScreenFlags (GameControl.cpp:2808–2814). */
			gameControlSetScreenFlags: (flag, op) => {
				if (!coreGameControl) {
					Log(LogLevel.ERROR, "GUIScript", "GameControlSetScreenFlags: no game control");
					return false;
				}
				return coreGameControl.setScreenFlags(flag, op);
			},
			/** GUICommonWindows.SelectionChanged (GUICommonWindows.py:350–358) calls the
			 * PortraitWindow module's UpdatePortraitWindow (PortraitWindow.py:316–397);
			 * the port's binding refreshes the bound PORTWIN and is a no-op before it. */
			updatePortraitWindow: () => PortraitWindowGui.updatePortraitWindow(),
			/** GUICommonWindows.py:359 `Container.CloseContainerWindow()` — the port's
			 * module function (Container.js) owns the bound container window. */
			closeContainerWindow: () => ContainerGui.closeContainerWindow(),
			/** GUICommonWindows.py:310 → InventoryCommon.OnDropItemToPC
			 * (InventoryCommon.py:161–171). The law itself now lives in the engine
			 * function — the party gate (:164–165), the MsgSys clear (:167) and
			 * DropDraggedItem(pc, -3) (:170) — so this seam only supplies the svc
			 * (rule 13: a host copy of an engine law is a stand-in to delete). */
			onDropItemToPC: (pcID) => {
				const id = Number(pcID);
				if (!game) {
					Log(LogLevel.ERROR, "GUIScript", "OnDropItemToPC: no game");
					return;
				}
				inventoryCommonOnDropItemToPC(
					{
						gs: guiScript,
						getPC: () => game.findPC?.(id) ?? null,
						getPartySize: () => game.getPartySize?.(false) ?? 0,
						refresh: () => {},
					},
					game.findPC?.(id) ?? null,
				);
			},
			/** GemRB.GetPartySize (GUIScript.cpp:4772–4777) — `game->GetPartySize()`. */
			getPartySize: () => game?.getPartySize?.(false) ?? 0,
			/** GemRB.GetPCStats (GUIScript.cpp:5739–5790) — the performance dict the
			 * record/information pages read (kills, favourites, quiet slots). The
			 * scripting side holds actor handles, so the slot form is accepted too. */
			getPCStats: (which) => guiScript.GetPCStats?.(guiScript, which) ?? null,
			maxPartySize: dictionary.get("MaxPartySize") ?? 6, // GameCheck.py:13
			// GameCheck.py:13–78 game-family flags. Some scripts read the plain fields
			// (`svc.isIWD2` in Clock.js:30, `svc.isBG2OrEE` in MenuWindow.js:199) while
			// others call the GameCheck functions over `svc.gameType` — both are derived
			// from the same GameCheck law here, so they cannot disagree, and a headless
			// boot no longer sees `undefined` (W10-GUISC3-5).
			...guiGameFamilyFlags(),
			// IsTOB (GameCheck.py:65–66) reads the `oldgame` GUI variable, which Start.py
			// sets during boot, so it is evaluated per call rather than frozen with the
			// install-level flags above.
			isTOB: gameCheckIsTOB(guiFamilyFlagsProbe()),
		};
		// GUICommon.GetWindowPack (GUICommon.py:21–53): the pack is the *script* law, computed from
		// this facade's own SV_WIDTH/SV_HEIGHT + HasResource, exactly as the Python reads the globals.
		// A host that opened a specific pack overrides it (apps/game pins the pack its CHU loader
		// used); the seam used to be the ONLY answer, so a host-less boot fed "" to every pack site
		// and the death window never loaded (WP28-1, r2118).
		const pack = () => guiHooks.windowPack?.() || GUICommonGui.windowPack(svc);
		svc.windowPack = pack;
		svc.getWindowPack = pack;
		return svc;
	}

	/**
	 * The GemRB module facade the window scripts loaded by name call
	 * (GUIScript.cpp bindings): GetVar keeps None (`null`) for unset variables,
	 * unlike the numeric GUIWORLD view above, because scripts test it
	 * (`GetVar("PlayMode") is not None`, CharGenCommon.py:90–94).
	 */
	/** GemRB.CreateString (GUIScript.cpp:5543–5552) → Interface::UpdateString (Interface.cpp:1345–1353). */
	function guiCreateString(ref, text) {
		return interfaceUpdateString(ref, text, {
			getStringFrom: (r, f) => (tlkImporter ? tlkImporter.getString(r, f) : rawString(r)),
			dictionary,
			hasFeature: hf,
			strings: tlkImporter,
			strings2: altStringSeams,
		});
	}

	/** SaveCharacter (GUIScript.cpp:4273–4282) and ExportParty (Actions.cpp:6210–6220). */
	const writeCharacterExport = (name, actor) =>
		runCharacterExport(
			() =>
				writeCharacter(
					{
						config: characterConfig,
						hasFeature: hf,
						putActor: (a) => putCharacter(a, { hasFeature: hf }, textEncodingLabel()),
						getString,
						userProfilePath,
						writeFile: writeCharacterFile,
					},
					name,
					actor,
				),
			name,
		);
	if (script) script.runtime.writeCharacter = writeCharacterExport;

	/** GUIOPT.py:286–338; GUIScript.cpp:3972–3975,4295–4298. */
	function setGameplayOption(name, value, { startup = false } = {}) {
		dictionary.set(name, value);
		for (const window of guiHooks.windowManager?.windows ?? []) window.redrawControls(name);
		if (name === "Difficulty Level") game.difficulty = value;
		if (!startup) refreshActorConfig();
	}

	let pendingMovie = null;
	function playGameMovie(ref, flags) {
		// GemRB.PlayMovie (GUIScript.cpp:4217–4221): the played-once gate around the call.
		// Interface.playMovie writes the marker (Interface.cpp:2249–2251); nothing read it
		// before r2091, so GUIOPT's CREDITS button replayed on every click (found-issues MOVIE-2).
		return playMovieBinding(dictionary, ref, flags, (movieRef) => {
			const override = guiHooks.windowServices?.playMovie;
			if (override) return override(movieRef, flags);
			if (!makeMoviePlayer) {
				Log(LogLevel.DEBUG, "Interface", "Movie playback is unavailable for {}", movieRef);
				return -1;
			}
			const play = () =>
				interfacePlayMovie(movieRef, {
					config,
					gamedata: gameData,
					music: getMusicMgr(),
					ambientManager: getAmbientManager(),
					makeMoviePlayer,
					// the platform time seam (rule 14): MoviePlayer's steady_clock stand-in
					getMicroseconds: () => Math.round(getMilliseconds() * 1000),
					gameControl: coreGameControl,
					game: gameRef.game, // SetCutSceneMode's CS_HIDEGUI (Interface.cpp:2224)
					windowManager: guiHooks.windowManager,
					video,
					saveConfig: guiHooks.windowServices?.saveConfig,
				});
			// MOVIE-4: a script may ask for the next film in the same step; upstream comes to it when the first has ended
			const result = pendingMovie ? pendingMovie.then(play) : play();
			if (result?.then) {
				const task = result.finally(() => {
					if (pendingMovie === task) pendingMovie = null;
				});
				pendingMovie = task;
				return task;
			}
			return result;
		});
	}

	// Py_NoneAsInt (GUIScript.cpp:3925): the magic int32 standing in for Python None
	// inside the GUI variable dictionary. Both facades (guiScriptSvc and guiScript) read
	// it, so it is declared once, above them.

	/** GetIniText — the `gem-<INIConfig>` text GUIOPTExtra lists (GUIOPTExtra.py:124–127).
	 * Upstream parses it with Python's configparser after `GemRB.SaveConfig ()`; the port
	 * reads the same file through the engine's own stream, falling back to the mounted
	 * install. Port addition: no `GemRB` binding exists for it, so it rides the facade as
	 * the `core->config`/filesystem stand the script needs (rule 1 deviation note). */
	function readIniText(name) {
		const ref = String(name ?? "").toUpperCase();
		const stream = FileStream.openFile(name);
		if (stream) {
			try {
				const bytes = stream.read(stream.size);
				return bytes instanceof Uint8Array ? new TextDecoder("windows-1252").decode(bytes) : null;
			} finally {
				stream.close();
			}
		}
		return scheduler.getTextSync(ref, extToType("ini")) ?? null;
	}

	/** The live settings as SaveConfig would write them (GUIOPTExtra.py:133–136, CONFLIST-1). */
	const readConfigText = () => currentConfigText({ dictionary, gamedata: gameData });

	/**
	 * The `core`/`displaymsg` seams a `GemRB.*` binding reads off its first argument (`gs`).
	 *
	 * GUIScript.cpp installs its method table on the very object it hands the scripts, so upstream's
	 * `gs` and the scripts' `GemRB` are one bag. The port had split these seven onto `guiScript` (the
	 * plugin's module services) alone, so `GemRB.UseItem`'s `gs.gameControl` (GUIScript.cpp:11213–11298,
	 * reached from `InventoryCommon.js`'s quick-item press) read `undefined` and threw. One canonical
	 * home, spread into both bags.
	 */
	const scriptCoreSeams = {
		gameControl: coreGameControl,
		itemTypes,
		generateAction: (text) => script?.textCompiler.generateAction(text) ?? null,
		// SetCurrentContainer (GUIScript.cpp) — the container the actor is looking into.
		setCurrentContainer: (actor, container) => setCurrentContainer(actor, container),
		/** core->GetCurrentContainer — what `GetContainerItem`/`ChangeContainerItem` read; without
		 * this name the module's guarded read fell back to null and both bindings always answered
		 * "no container" (wave-17 W17-S5-02). */
		getCurrentContainer: () => interfaceGetCurrentContainer(),
		/** `Log(INFO, "GUIScript", …)` (GUIScript.cpp:11257–11264) — the script-level trace line the
		 * spell/item paths print through; the facade had no such name, so all seven fell silent. */
		log: (message) => Log(LogLevel.MESSAGE, "GUIScript", "{}", message), // CHU-88: no INFO level
		/** GemRB.SetEventFlag (GUIScript.cpp) — the selection-change repaint seam. */
		setEventFlag: (flag) => setEventFlag(flag),
		getPlt: cache.peekPlt,
		getPalette256: palettes256At,
		getTranslucentShadows: () => dictionary.get("Translucent Shadows") ?? 0,
		/** `core->GetString(HCStrings)` (`Interface.cpp:1377–1380`) — the ordinal is a row of
		 * `strings.2da`, never a TLK strref (`DisplayMessage.cpp:112–125`). Every control that
		 * shows a constant string needs this name, not the raw `getString` (round-52 WMT52-1:
		 * `WorldMapControl`'s travel-time tooltip printed TLK 184, a Nalia line, where the row
		 * resolves to "Traveling Hours"). */
		getHCString: hcString,
		/** gamedata->GetResourceHolder<ImageMgr> (PythonConversions.cpp:94–107):
		 * every ImageMgr plugin in the order the engine tries them — MOS first
		 * (MOSImporter : ImageMgr, so `SetBackground("STARTOLD")` is a mosaic),
		 * then the static image formats. Same order as this file's `mapImage`.
		 * It lives here because `SetBackground` reaches it through `svc.gs` (LSB-1). */
		getImage: (ref) => cache.peekMosSprite(ref) ?? cache.peekImageMgr(ref)?.getSprite2D?.() ?? null,
	};

	/**
	 * LevelUp.py:86–173's preparation, run by the core LevelUp port. LUCommon.py:434–436 reads
	 * both HP gates off the GUI dictionary; GameCheck.IsAnyEE (LUCommon.py:390–403) and IsBG1
	 * (:435–436) are injected because core/ cannot import GUIScripts/GameCheck.
	 */
	function prepareLevelUpSeam(pc) {
		return prepareLevelUpActor(pc, gameData, classTables, {
			getVar: (name) => dictionary.get(name) ?? 0,
			isAnyEE: guiGameFamilyFlags().isAnyEE,
			isBG1: guiGameFamilyFlags().isBG1,
		});
	}

	// GUIREC.py:328–381 — the advancing class is displayed first even
	// when its level lives in IE_LEVEL2 (LUCommon.py:134–142).
	function classProgress(pc) {
		const row = classTables.id2ClassName[pc.getStat(IE.IE_CLASS)];
		if (!row) return [];
		const levels = [IE.IE_LEVEL, IE.IE_LEVEL2, IE.IE_LEVEL3].map((s) => pc.getStat(s));
		return getClassProgress(
			gameData,
			row,
			levels,
			pc.getStat(IE.IE_XP),
			dualClassInfo(pc, gameData, classTables),
		);
	}

	/** DCMainDonePress's numeric class switch (DualClass.py:148–240), run by core/DualClass.js. */
	async function dualClassSeam(pc, newClassName, opts = {}) {
		// DualClass.py:511–534 — the window supplies its picks. A direct
		// switch uses the same slot tables without opening a picker.
		const family = guiGameFamilyFlags();
		const grants =
			family.isPST || family.isIWD2
				? {}
				: {
						saveProfs: (actor) => saveDualClassProfs(actor, newClassName, guiScriptSvc()),
						dumpItems: (actor) => dumpUnusableItems(actor, guiScriptSvc()),
						grantSpells: (actor, name) => grantDualClassSpells(actor, name, guiScriptSvc()),
					};
		const r = dualClass(pc, gameData, classTables, newClassName, { ...grants, ...opts });
		if (r.ok) pc.refreshEffects?.();
		return r;
	}

	function guiScriptSvc() {
		const svc = {
			/** LevelUp.py and DualClass.py do this work in the GUI script itself, so the script
			 * facade carries it. Only the host bag used to, so the facade-driven windows (the
			 * engine's own dispatch, IWD2/PST) refused level-up and dual-class (CHU-66). */
			prepareLevelUp: prepareLevelUpSeam,
			dualClass: dualClassSeam,
			devEntry: guiHooks.devEntry, // DevStart/DevSetup recipe (mechanics/runtime/boot-order.md §3)
			entryFailed: guiHooks.entryFailed,
			...dialogGuiSvc(),
			...scriptCoreSeams,
			/** core->timer.SetMoveViewPort (GlobalTimer.cpp:43–60) — MapControl::UpdateViewport
			 * (MapControl.cpp:210–221) recentres the game view through it on every area-map
			 * click and drag. The GUI script bag lacked it, so the map logged a refusal and
			 * the view never moved (found by the full chu:live map sweep, CHU-22). */
			setMoveViewPort: (p, speed, center) => timer.setMoveViewPort(p, speed, center),
			/** GemRB.SetGlobal (GUIScript.cpp:4128–4155) reaches the variable store through
			 * GSUtils' SetVariable (`GSUtils.cpp:1787–1829`), which addresses `game->locals`,
			 * an area's or an actor's. The port owns that law on the script runtime
			 * (`ScriptVariables`), so the facade hands the binding the same instance the
			 * script engine uses — without it the binding logged "no variable store" and
			 * every GUI write (the APPEARANCE disguise pair, the PST Specialist) was a no-op. */
			get variables() {
				return script?.runtime?.variables ?? null;
			},
			/** GemRB.LoadWindow (GUIScript.cpp:518–527): WindowManager::LoadWindow
			 * (WindowManager.cpp:87–100, the AlphaChannel flag folded in at
			 * :527–529). The host's own manager wins when it supplies the seam
			 * (apps/game routes it through its pack-aware importer); otherwise the
			 * attached WindowManager serves it; a headless boot with no manager
			 * gets a logged refusal (rule 12) instead of a TypeError — upstream
			 * ABORT_IF_NULLs there because a WindowManager always exists. */
			loadWindow: (id, pack, pos) => {
				const host = guiHooks.windowServices?.loadWindow;
				if (host) return host(id, pack, pos);
				const wm = guiHooks.windowManager;
				if (wm) return wm.loadWindow(id, pack, pos);
				Log(
					LogLevel.ERROR,
					"GUIScript",
					"LoadWindow({}, {}): no window manager attached",
					id,
					pack,
				);
				return null;
			},
			/** GemRB.GetVar (GUIScript.cpp:4054–4075) / SetVar (GUIScript.cpp:3956–3977) — the GUI variable
			 * dictionary the controls bind to. Python None round-trips through the `Py_NoneAsInt`
			 * magic (GUIScript.cpp:3925): SetVar(None) stores it and GetVar answers None for it
			 * or for a missing key (:4061–4067). SetVar ends with UpdateActorConfig ()
			 * (:3975, upstream's own comment: "this is a hack to update the settings deeper in
			 * the core"), so a slider that writes Difficulty Level or Effect Text Level takes
			 * effect at once instead of at the next load. */
			getVar: (name) => {
				const value = dictionary.get(String(name));
				return value === undefined || value === PY_NONE_AS_INT ? null : value;
			},
			setVar: (name, value) => {
				const key = String(name);
				const stored = value === null || value === undefined ? PY_NONE_AS_INT : Number(value) | 0;
				dictionary.set(key, stored);
				// Game::difficulty is the canonical store for the difficulty slider (the same
				// two-write law setGameplayOption follows), and UpdateActorConfig reads it from
				// there through refreshActorConfig's getter.
				if (key === "Difficulty Level") game.difficulty = stored;
				refreshActorConfig();
			},
			/** GemRB.SetFullScreen (GUIScript.cpp:11533–11539) → Video::SetFullscreenMode
			 * (Video.h:125) — the GUIOPT Full Screen checkbox (GUIOPT.py:176–178). */
			setFullScreen: (on) => video.setFullscreenMode(on),
			getOption: (name) => dictionary.get(name) ?? GUIOPTGui.gameplayOptionDefaults[name],
			setOption: setGameplayOption,
			// `gamedata` is the `defaults` reader SaveConfig opens itself
			// (Interface.cpp:2404–2406); without it the dump had nothing to write (wave 19 W19-S1-02).
			// `GemRB_SaveConfig` (`GUIScript.cpp:4295–4299`) runs `UpdateActorConfig()` *before* the
			// dump — "Button doesn't trigger this in its OnMouseUp handler where it calls SetVar" —
			// so a page that closed without the port's write-time refresh still persists the values
			// the core actually derived. The seam had lost the call (round-53 OPT53-2), and the
			// first fix put it only in the no-host fallback, which the live host never reaches
			// (RV58-2). The host sink is read at call time: chargen installs it after boot.
			saveConfig: () => guiSaveConfig(guiHooks.windowServices?.saveConfig),
			/** Port addition (ASSIGNKEYS-1): bind keymap rows to other keys and remember them. */
			bindKeys(changes) {
				for (const row of changes.keys()) keyMap.assign(row, 0);
				for (const [row, code] of changes) {
					if (code) keyMap.assign(row, code);
					dictionary.set(keySetting(row), code);
				}
			},
			getToken: (name) => tokenDictionary.get(name) ?? null,
			// GemRB.SetToken (GUIScript.cpp:3910–3923): a None value ERASES the token (:3916–3918).
			setToken: setTokenSeam,
			setNextScript: (name) => interfaceSetNextScript(name),
			// The two-argument form is the one GUIScripts use (`svc.loadTable(name, silent)`,
			// `svc.getSpell(ref, true)`): upstream defaults `silent` to false (`GameData.h:142`,
			// `:148`), the facade keeps the port's quiet default and honours an explicit argument
			// instead of dropping it (ARITY-COV-1).
			loadTable: (name, silent = true) => gameData.loadTable(name, silent),
			getSpell: (ref, silent = true) => gameData.getSpell(ref, silent),
			/** GUICommon.py:85–89 — the PST arm of OpenFloatMenuWindow calls the module; the
			 * facade is the `GemRB` global it reaches, so the hook hands it back in. */
			openFloatMenuWindow: (x, y) =>
				FloatMenuWindowPstGui.openFloatMenuWindow(guiScriptSvc(), x, y),
			getButtonFont: () => getButtonFont(), // core->GetButtonFont() (Button.cpp:23)
			getScrollbarTemplate: cache.peekScrollbarTemplate, // ScrollView.cpp:114–118
			// Wave 18 W18-S5-03 — the names the binding bodies read and no bag carried.
			// Button/ScrollView construction (GUIScript.cpp:1985–2117) needs a BAM factory;
			// LoadSymbol (GUIScript.cpp:921–933) wraps an ids table (PST GUIREC.js:362);
			// GetWorldMap/UpdateWorldMap are `core->` reads (Interface.cpp:1294–1297, :2629–2657).
			getAnimationFactory: cache.peekBamFactory,
			loadSymbol: (name) => idsAdapter(cache.peekIds(name)),
			// GemRB.GetWorldMap takes an optional area (GUIScript.cpp:2798–2841): with one,
			// Interface::GetWorldMap(:1296–1310) finds that map; without, the current one.
			getWorldMap: (area) => worldMapFor(area),
			updateWorldMap: updateWorldMapSeam,
			getMosaic: (name) => cache.peekMosSprite(name),
			// WorldMapControl.cpp:35 — `gamedata->GetAreaAlias` for PST's aliased area names.
			// The bag the engine's own dispatch builds is the control's service object
			// (createView's `svc`), and it carried neither key, so the alias probe logged a
			// false "no GameData" on every world-map open (WMT-2, r2103). A reader, not a
			// `gameData` member, so it cannot shadow a host bag's own `gameData`.
			getGameData: () => gameData,
			/** Local wall-clock hour (iwd2/Start.py:33 `datetime.now()`). Port addition:
			 * Python's calendar call has no C++ counterpart, and "time" is one of the
			 * closed platform boundaries (platform-interface.md) — the precedent inside
			 * the engine is Interface.js's `Date.now()` timer clock (Interface.js:4491). */
			getLocalHour: () => new Date().getHours(),
			/** GemRB.GetSprite (GUIScript.cpp:3520–3564) — the binding the GUI scripts call
			 * as `GetSprite(resref[, grad, cycle, frame, size])`. A **method**, because
			 * `installPythonBindings` resolves `PY_BINDINGS.GetSprite` through
			 * `callAlias`'s `fn.apply(svc, args)` (GUIScript.js:4621–4633): a `(gs, …)`
			 * arrow would read the resref as the facade. Until r2081 no camel seam existed,
			 * so every `GemRB.GetSprite` call fell into the "facade has no seam" log. */
			getSprite(source, palidx = -1, cycle = 0, frame = 0, size = 0) {
				return guiGetSprite(this, source, palidx, cycle, frame, size);
			},
			/** core->GetPalette16 (Interface.h:402) — the gradient table GetSprite's
			 * `palidx >= 0` branch copies from (GUIScript.cpp:3560) and `setBAM`'s Forma
			 * palette takes (:3556–3563). Without the seam both read `undefined` and
			 * skipped the recolour with no log; the interface's own rule is that an
			 * out-of-range index falls back to palette 0, which `palettes16At` already does. */
			getPalette16: (idx) => palettes16At(idx)?.colors ?? null,
			/** GemRB.GEMRB_VERSION (GUIScript.cpp:13225) — the module's version constant. The
			 * scripts spell it `GemRB.Version`, which the module never defines (FA-45); the port
			 * publishes the name that exists and the scripts read it. */
			GEMRB_VERSION,
			getScreenSize: () => guiHooks.windowManager?.screenSize() ?? { w: 640, h: 480 },
			/** GemRB.GetGameString (GUIScript.cpp:275–297) — STR_LOADMOS/STR_AREANAME/
			 * STR_TEXTSCREEN off the live Game — bg2/LoadScreen.py:41 reads STR_LOADMOS
			 * through it, GUIMACommon and TextScreen likewise. */
			getGameString: (index) => guiGetGameString(index, game),
			/** GemRB.GetSystemVariable (GUIScript.cpp:9676–9716) — the InterfaceConfig
			 * attributes (Width/Height/Bpp/GamePath/SavePath/GemRBUnhardcodedPath),
			 * Interface::INIConfig and the EventMgr::TouchInputEnabled static. */
			getSystemVariable: (index) =>
				guiGetSystemVariable(index, {
					config,
					getINIConfig,
					touchInput: () => EventMgr.TouchInputEnabled,
				}),
			/** GameCheck.HasMod's weidu.log read (GameCheck.py:92–116) — the host filesystem's
			 * synchronous read, latin-1, wired here so mod detection can answer in a real boot
			 * instead of always falling back to "no" (wave-17 W17-S6-10). */
			readTextFile: createLooseTextReader(filesystem),
			bg2Demo,
			loadMusicPL:
				guiHooks.windowServices?.loadMusicPL ??
				((ref, hard = 0) => {
					const music = getMusicMgr();
					if (music) return music.switchPlayList(ref, Boolean(hard));
					Log(LogLevel.DEBUG, "GUIScript", "Playlist playback is unavailable for {}", ref);
					return -1;
				}),
			playMovie: playGameMovie,
			/** GemRB.PlaySound (GUIScript.cpp:3739–3781) — both arms of the one
			 * binding. An **int** first argument is a defsound.2da row:
			 * `PlayDefaultSound(index, channel)` (:3747–3751), channel defaulting to
			 * GUI (:3744) and a string naming a channel resolved through
			 * `AudioSettings::GetChannelByName` (:3748–3750). Anything else is a
			 * sound ResRef played through the ScreenAction preset (:3755–3774); the
			 * host's audio seam serves that arm (the host has no SDL mixer of its own),
			 * so it stays a delegation. The port used to expose only the ResRef arm under
			 * this name and a separate invented `playDefaultSound`, which is why
			 * `GemRB.PlaySound(DEF_IDENTIFY)` (InventoryCommon.py:979,992;
			 * GUISTORE.py:1133,1596,1837) resolved to nothing (r2073). */
			playSound: (ref, channel = null, x = 0, y = 0, flags = 0) => {
				// GUIScript.cpp:3774–3775 — `if (pyref == Py_None && (flags & GEM_SND_SPEECH))
				// core->GetAudioPlayback().StopSpeech();`: a null ref with the speech flag stops the
				// speaking channel instead of playing anything (GEM_SND_SPEECH = 4,
				// Audio/Playback.h:16; TextScreen.py:191 stops a line this way).
				if ((ref === null || ref === undefined) && flags & 4) {
					getAudioPlayback()?.stopSpeech?.();
					return undefined;
				}
				if (typeof ref === "number") {
					const name = typeof channel === "string" ? channel : null;
					return playDefaultSoundIdx(ref, name ? getChannelByName(name) : SFXChannel.GUI);
				}
				const seam = guiHooks.windowServices?.playSound ?? guiScript.playSound;
				if (flags || x || y) return seam(ref, { pos: x || y ? { x, y } : null, channel });
				return seam(ref, channel ?? undefined);
			},
			/** LoadScreen.StartLoadScreen — the module call GUILOAD.py:146 makes when a save is
			 * entered from inside a running game (a GUIScript module call, not a GemRB
			 * binding, so it goes through the same dispatch LoadMap's own
			 * StartLoadScreen/SetLoadScreen uses, Game.cpp:872–875). */
			startLoadScreen: () => runGUIScript("LoadScreen", "StartLoadScreen"),
			/** GemRB.HardEndPL (GUIScript.cpp:3863–3868) — `core->GetMusicMgr()->HardEnd()`:
			 * stop the playlist at once (TextScreen.py:91,174). */
			hardEndPL: () => {
				const music = getMusicMgr();
				if (!music) {
					Log(LogLevel.DEBUG, "GUIScript", "HardEndPL: no music manager");
					return;
				}
				music.hardEnd();
			},
			/** GemRB.SoftEndPL (GUIScript.cpp:3842–3847) — `core->GetMusicMgr()->End()`, the
			 * fade-out through the playlist's exit segment (MUSImporter.cpp:161–173). It was a
			 * logged no-op until r2091 (found-issues M2), while its siblings were wired. */
			softEndPL: () => {
				const music = getMusicMgr();
				if (!music) {
					Log(LogLevel.DEBUG, "GUIScript", "SoftEndPL: no music manager");
					return;
				}
				music.end();
			},
			/** GemRB.UpdateVolume (GUIScript.cpp:7981–7993) — type 1 music, 2 ambients,
			 * 3 (the default) both, through the MusicLoop and AmbientMgr stores. */
			updateVolume: (type = 3) => {
				if (type & 1) getMusicLoop()?.updateVolume();
				if (type & 2) getAmbientManager()?.updateVolume();
			},
			/** GemRB.GameGetReputation (GUIScript.cpp:4815–4820) — `game->Reputation`,
			 * the party value scaled by ten (TextScreen.py:24). */
			gameGetReputation: () => (game ? Math.trunc(game.reputation ?? 0) : null),
			/** GemRB.GameSwapPCs (GUIScript.cpp:6006–6016) — `Game::SwapPCs`
			 * (Game.cpp:1638–1657): a portrait dragged onto another swaps party order
			 * (GUICommonWindows.py:306). */
			gameSwapPCs: (pc1, pc2) => {
				if (!game) {
					Log(LogLevel.ERROR, "GUIScript", "GameSwapPCs: no game");
					return;
				}
				game.swapPCs(pc1, pc2);
			},
			/** GemRB.GameControlToggleAlwaysRun (GUIScript.cpp:3279–3286) —
			 * `GET_GAMECONTROL()->ToggleAlwaysRun()` (GameControl.cpp:2920–2924), the
			 * Always Run key (GUICommonWindows.py:389). */
			gameControlToggleAlwaysRun: () => {
				if (!coreGameControl) {
					Log(LogLevel.ERROR, "GUIScript", "GameControlToggleAlwaysRun: no game control");
					return;
				}
				coreGameControl.toggleAlwaysRun();
			},
			/** GemRB.GameControlSetTargetMode (GUIScript.cpp:3206–3222) — `mode` is only
			 * the GA_ACTION bits, and `targetTypes` is those bits OR'd with the caller's
			 * filter (default GA_SELECT | GA_NO_DEAD | GA_NO_HIDDEN | GA_NO_UNSCHEDULED).
			 * ActionsWindow.ActionQWeaponPressed passes the attack filter explicitly
			 * (ActionsWindow.py:560), GUICommon.OpenFloatMenuWindow's non-PST arm clears
			 * the armed mode with the default (GUICommon.py:88). */
			gameControlSetTargetMode: (
				mode,
				types = GA.SELECT | GA.NO_DEAD | GA.NO_HIDDEN | GA.NO_UNSCHEDULED,
			) => {
				if (!coreGameControl) {
					Log(LogLevel.ERROR, "GUIScript", "GameControlSetTargetMode: no game control");
					return;
				}
				const action = mode & GA.ACTION;
				coreGameControl.setTargetMode(action);
				coreGameControl.targetTypes = action | types;
			},
			/** GemRB.GameControlGetTargetMode (GUIScript.cpp:3232–3242). */
			gameControlGetTargetMode: () => coreGameControl.getTargetMode(),
			/** GemRB.GetGUIFlags (GUIScript.cpp:3990–3995) — `game->ControlStatus`, the
			 * GS_ screen bits MenuWindow's AI toggle and CommonWindow's pane probes read
			 * (MenuWindow.py:290, CommonWindow.py:14,36). */
			getGUIFlags: () => (game ? game.controlStatus : null),
			/** GemRB.GameSetScreenFlags (GUIScript.cpp:3137–3144) — `Game::SetControlStatus`
			 * (Game.cpp:1409–1416: set the bits, signal EF_CONTROL, report success). The
			 * port's scripts call the binding by this name. */
			setGUIFlags: (bits, op) => (game ? game.setControlStatus(bits, op) : false),
			setFeature,
			quit: () => setQuitFlag(getQuitFlag() | QuitFlags.EXITGAME),
			canSave: () => saveGames.services.canSave(),
			getSaveGames: () => saveGames.getSaveGames(),
			// GUISAVE.py:38,197 — share the host transaction when one is installed.
			gamePreview:
				guiHooks.windowServices?.gamePreview ??
				(() => (video ? guiHooks.windowManager?.getScreenshotPreview(video) : null)),
			saveGame:
				guiHooks.windowServices?.saveGame ??
				((save, name, preview) => saveGames.createSaveGame(save, name, preview)),
			/** GemRB.SaveGame's other prototype, `SaveGame(position[, version, preview])`
			 * (GUIScript.cpp:4319, :4376–4383): `CreateSaveGame(slot,
			 * MultipleQuickSaves, preview)` — the slot form pst/GUISAVE.py:287 uses for
			 * its QuickSavePressed. */
			saveGameSlot: (index, preview = null) =>
				saveGames.createSaveGameAtIndex(index, preview, true, Boolean(config.MultipleQuickSaves)),
			// GemRB.DeleteSaveGame (GUIScript.cpp:4407–4415 → SaveGameIterator.cpp:709)
			// — GUILOAD.py:189.
			deleteSaveGame:
				guiHooks.windowServices?.deleteSaveGame ?? ((save) => saveGames.deleteSaveGame(save)),
			/** GemRB.LoadGame(save[, version]) (GUIScript.cpp:324–331) is
			 * `core->SetupLoadGame` and nothing else: it replaces the queued holder
			 * (Interface.cpp:2505–2509), so a second request before the next frame wins
			 * and two loads never interleave. HandleFlags loads it (:845–851), and BO-6
			 * holds QF_ENTERGAME until the port's async load settles. It used to be the
			 * immediate loader, which let two requests race on one Game and kept the
			 * first (PR57-7). Returns true so GUILOAD's host-seam await proceeds. */
			loadGame: (save, versionOverride = GAMVersion.GemRB) => {
				// Port addition (ONEENGINE-1): a host that starts every game with a new engine takes the save.
				if (guiHooks.loadGame) return guiHooks.loadGame(save);
				queueLoadGame(save, versionOverride);
				return true;
			},
			setupLoadGame: queueLoadGame,
			// LoadGame(None) (Interface.cpp:2544–2550). A pregame host may already
			// have loaded the default GAM; the campaign chooser selects the WMP.
			prepareCampaign: () =>
				!getWorldMap() ||
				(!game.npcs.length && !game.pcs.length) ||
				game.currentCampaign !== (campaign?.name ?? "")
					? loadCampaignTemplate(gameNameResRef, ...getWorldMapNames())
					: undefined,
			rumourOf,
			gs: guiHooks.windowServices?.gs ?? guiScript, // GUIScript-module seams
			hasFeature: hf,
			// SpriteFromPy for a resref (PythonConversions.cpp:94–107): an ImageMgr sprite.
			getPicture: (ref) => cache.peekImageMgr(ref)?.getSprite2D?.() ?? null,
			// GET_ACTOR_GLOBAL: party ids below 1000 resolve through Game::FindPC.
			// core->GetGame() for the scripts' Game-side helpers (SetGameGUIHidden, …) — the
			// 55 binding sites that read `gs.game` take it here. A getter, not the boot-time
			// snapshot the literal used to capture: a facade built before LoadGame/StartGame
			// pinned the null and every one of those guards answered "no game" (r2110).
			get game() {
				return gameRef.game;
			},
			getPlayer: (slot) => game.findPC(slot),
			countEffects: (id, name, param1, param2, resource = "", source = "") =>
				guiCountEffects(guiScript, id, name, param1, param2, resource, source),
			createPlayer: (ref, slot, importChar = 0, version = 0) =>
				guiCreatePlayer(game, gameData, ref, slot, importChar, version),
			createItem: (pc, ref, row, count, charge1, charge2) =>
				guiCreateItem(guiScript, pc, ref, row, count, charge1, charge2),
			// GemRB.SetupQuickItemSlot (GUIScript.cpp:10918–10938) and
			// GemRB.SetEquippedQuickSlot (GUIScript.cpp:10958–11003), for the starting weapon of BG1:EE.
			setupQuickItemSlot: (pc, button, slot) => guiSetupQuickItemSlot(guiScript, pc, button, slot),
			setEquippedQuickSlot: (pc, slot, ability = -1) =>
				guiSetEquippedQuickSlot(guiScript, pc, slot, ability),
			// The rest of GUIScripts/Console.py's shorthands (W10-GUISC-2): upstream each
			// one is a GemRB.* binding, so the seams are the bindings themselves.
			// GemRB.ConsoleWindowLog (GUIScript.cpp:7997–8006) → SetConsoleWindowLogLevel
			// (Logging.cpp:58–69), with the same count clamp.
			consoleWindowLog: (level) =>
				setConsoleWindowLogLevel(level >= LOG_LEVEL.count ? LOG_LEVEL.DEBUG : level),
			// GemRB.MoveToArea (GUIScript.cpp:8067–8090): every SELECTED PC leaves its map
			// and joins the target one; a missing map is upstream's "Map not found!".
			moveToArea: (ref) => {
				const target = game.getMap(String(ref), true);
				if (!target) {
					Log(LogLevel.ERROR, "GUIScript", "MoveToArea: map {} not found", ref);
					return false;
				}
				for (let i = game.getPartySize(false); i-- > 0; ) {
					const actor = game.getPC(i, false);
					if (!actor?.Selected) continue;
					actor.getCurrentArea?.()?.removeActor(actor);
					target.addActor(actor, true);
				}
				return true;
			},
			// GemRB.CreateCreature (GUIScript.cpp:10023–10045): spawn at the given point,
			// else around the caller. The value is Map::SpawnCreature's return — the spawned
			// creature's GlobalID, 0 when nothing spawned (Map.cpp:2859, ScriptID at :2904) —
			// and Map.spawnCreature returns exactly that; the only in-tree caller of the
			// value is PST's Maze.py (SPAWN-R25-F4, r2115).
			createCreature: (pc, ref, px = -1, py = -1) => {
				const map = game.getCurrentArea?.();
				if (!map) {
					Log(LogLevel.ERROR, "GUIScript", "CreateCreature: no current area for {}", ref);
					return 0;
				}
				if (px !== -1 && py !== -1) return map.spawnCreature(new Point(px, py), String(ref));
				if (!pc) {
					Log(LogLevel.ERROR, "GUIScript", "CreateCreature: no actor for {}", ref);
					return 0;
				}
				return map.spawnCreature(pc.Pos, String(ref), new Size(10, 10));
			},
			// GemRB.CheckVar (GUIScript.cpp:4088–4112): sender is GameControl's last
			// actor, else the current area; the value is CheckVariable's (GSUtils).
			checkVar: (name, context = "GLOBAL") => {
				const sender = coreGameControl.getLastActor() ?? game.getCurrentArea?.() ?? null;
				if (!sender) {
					Log(LogLevel.ERROR, "GUIScript", "CheckVar: no sender for {}", name);
					return 0;
				}
				const value = script?.runtime?.variables?.checkVariable(sender, name, context) ?? 0;
				Log(LogLevel.DEBUG, "GUIScript", "{} {}={}", context, name, value);
				return value;
			},
			// GemRB.EvaluateString (GUIScript.cpp:7948–7962): the current area is the
			// sender, and the result is a boolean.
			evaluateString: (text) =>
				Boolean(script?.runtime?.evaluateString(game.getCurrentArea?.(), text)),
			// GemRB.SpellCast (GUIScript.cpp:11213–11250) — the console's `cast`.
			spellCast: (actor, type, spell, resRef) =>
				guiSpellCast(guiScript, actor, type, spell, resRef),
			addNewArea: (ref) => guiAddNewArea(guiScript, getCurrentWorldMap(game), ref),
			setMasterScript: (ref, map) =>
				setMasterScript(ref, map, "", {
					game,
					loadWorldMap: readWorldMapNow,
				}),
			enterCampaign, // CAMPAIGN-1
			getCampaign: () => campaign,
			/** The campaigns beside the game's own, for its menu. */
			getCampaigns: () => {
				const table = gameData.loadTable("campaign", true);
				return campaignNames(table).map((name) => readCampaign(table, name));
			},
			// core->ApplySpell (Interface.cpp:3646–3658), in its own argument order: the
			// GemRB.ApplySpell binding resolves the ids and the default caster before it calls this.
			applySpell: (ref, target, caster, level) =>
				actorServices.applySpell(ref, target, caster, level),
			// GemRB.DisplayString (GUIScript.cpp:12072–12087) without an actor.
			displayString: (strref, color) =>
				displaymsg.displayStringRef(strref, color, STRING_FLAGS.SOUND),
			// GemRB.FillPlayerInfo's GET_ACTOR_GLOBAL: PST's NewLife passes the party slot
			// (NewLife.py:219), the other chargens the actor.
			fillPlayerInfo: (pc, large, small, clear = 0) =>
				guiFillPlayerInfo(
					{ hasFeature: hf },
					guiActorOf({ game: gameRef.game }, pc),
					large,
					small,
					clear,
				),
			createString: (ref, text) => guiCreateString(ref, text),
			// Port-only journal-note edit (decisions 2026-12-06, wave 14): GUIJRNL's editor
			// implements the flow upstream's own Python leaves as a TODO ("too annoying to
			// implement", GUIJRNL.py:220-222). The helper lived only on the host-facing
			// `guiScript` object, so the scripts' `svc.updateJournalNote` was undefined and
			// Done never closed the editor (r2096). Same TLK override table as SetJournalEntry.
			updateJournalNote: (ref, chapter, text) =>
				updateJournalNote(gameRef.game, ref, chapter, text, (strRef, content) =>
					tlkImporter.updateString(strRef, content),
				),
			saveCharacter: (pc, name) => writeCharacterExport(name, pc),
			// GemRB.GameSetExpansion (GUIScript.cpp:3101–3113): only ever raises it.
			gameSetExpansion: (value) => {
				if (value >>> 0 <= game.expansion) return false;
				game.setExpansion(value);
				return true;
			},
			// GemRB.EnterGame (GUIScript.cpp:355–359): HandleFlags enters the game.
			enterGame: () => setQuitFlag(getQuitFlag() | QuitFlags.ENTERGAME),
			// GemRB.ExecuteString (GUIScript.cpp:7898–7919) → GameScript::ExecuteString.
			// The sender law: a numeric Slot != 0 resolves via FindPC (or
			// GetActorByGlobalID above 1000) with an "Actor not found!" error when
			// missing; Slot 0 (the scripts' common case) uses the GameControl's
			// hover object, falling back to the current map — never undefined.
			executeString: (text, slot = 0) => {
				if (!script?.runtime?.executeString) {
					Log(LogLevel.ERROR, "GUIScript", "ExecuteString: no script runtime for {}", text);
					return;
				}
				let sender = null;
				if (slot != null && typeof slot === "object") {
					sender = slot; // port-internal callers pass the Scriptable itself
				} else if (slot > 1000) {
					sender = game.getActorByGlobalID?.(slot) ?? null; // :7904–7908
				} else if (slot > 0) {
					sender = game.findPC?.(slot) ?? null;
				} else {
					sender = coreGameControl?.getHoverObject?.() ?? game.getCurrentArea?.() ?? null; // :7910–7914
				}
				if (!sender) {
					// upstream: RuntimeError("Actor not found!\n") — a logged refusal here (rule 12)
					Log(LogLevel.ERROR, "GUIScript", "ExecuteString: Actor not found! (slot {})", slot);
					return;
				}
				script.runtime.executeString(sender, text);
			},
			// GemRB.ChargeSpells (GUIScript.cpp:11665–11676).
			chargeSpells: (pc) => pc.spellbook.chargeAllSpells(),
			// GemRB.SetTimedEvent (GUIScript.cpp:1569–1586) → Game::SetTimedEvent.
			setTimedEvent: (fn, rounds, keep = false) => game.setTimedEvent(fn, rounds, keep),
			// GemRB.EndCutSceneMode (GUIScript.cpp:495–499) → core->SetCutSceneMode(false).
			endCutSceneMode: () =>
				interfaceSetCutSceneMode(false, {
					gameControl: coreGameControl,
					runGUI: (m, f) => runGUIScript(m, f),
					game: gameRef.game, // CS_HIDEGUI (Interface.cpp:1846–1848)
				}),
			// GemRB.QuitGame (GUIScript.cpp:377–381): QuitFlag = QF_QUITGAME (assigned).
			quitGame: () => setQuitFlag(QuitFlags.QUITGAME),
			// GemRB.GamePause (GUIScript.cpp:10157–10179): toggle, or set and report
			// whether the scripts are frozen; `quiet` carries the PF_* flags.
			gamePause: (pause, quiet = 0) => {
				if (pause === 2 /* PauseState::Toggle */) return togglePauseImpl(); // GUIScript.cpp:10169
				if (pause === 0 || pause === 1) {
					setPauseImpl(pause === 1, {
						quiet: Boolean(quiet & PauseFlags.QUIET),
						forced: Boolean(quiet & PauseFlags.FORCED),
					});
				}
				return coreGameControl.getDialogueFlags() & DF_FREEZE_SCRIPTS ? 1 : 0;
			},
			// GET_GAME() (GUIScript.cpp, ~20 bindings): the facade lacked it, so GetEffects,
			// GetSlots, LeaveParty, UseItem, SetGlobal … threw a TypeError under their upstream
			// names (wave-16 W16-S5-04).
			getGame: () => gameRef.game,
			/** Port addition (DLGVIEW-1): the message window's second camera move of a dialog. */
			aimDialogCamera: () => dialogHandler?.aimCamera(),
			// GetIniText — the `core->config`/filesystem stand GUIOPTExtra.py:124–127 reads
			// (port addition, see readIniText above).
			getIniText: readIniText,
			getConfigText: readConfigText,
			/** Port addition (rule 1): the BG2:EE portrait pane's magnifier toggles the
			 * engine's "Reveal Details" mode (`PortraitWindow.js` `bindRevealDetails`). GemRB
			 * has no Python binding for it — the behaviour is `GameControl`'s own — so the
			 * facade exposes it for the scripted control and logs when the control lacks it. */
			toggleRevealDetails: () => {
				if (typeof coreGameControl?.toggleRevealDetails !== "function") {
					Log(
						LogLevel.ERROR,
						"GUIScript",
						"toggleRevealDetails: the game control has no reveal toggle",
					);
					return false;
				}
				return coreGameControl.toggleRevealDetails();
			},
			/** Whether that mode is on, so a rebuilt pane lights its button (port addition). */
			isRevealingDetails: () => coreGameControl?.revealDetails === true,
			/** GemRB::Console's `Exec` evaluation (Console.py:106) — upstream Python's own
			 * `eval`, which the port supplies as a module function. Port addition: a host with
			 * a stricter source-evaluation policy installs its own `(cmd, scope, write)`
			 * evaluator on its bag and `exec` prefers it. */
			evalConsoleCommand: ConsoleGui.evaluateConsoleCommand,
			// core->config.GamePath — the console's history file joins it
			// (Console.cpp:142,152) and GUIOPTExtra's parsed ini lives under it
			// (GUIOPTExtra.py:127). A `core->` value, not a Python binding.
			gamePath: config.GamePath ?? "",
			// core->GetDisplayMessage(): every GUIScript.cpp entry point may print through
			// it — SetEquippedQuickSlot's curse refusal and set feedback do (`GemRB.
			// SetEquippedQuickSlot` -> GUIScript.cpp:10958–11003). `guiScript` carried it,
			// the facade did not, so a bag-bound `svc.SetEquippedQuickSlot(pc, …)` threw.
			displaymsg,
			// CheckFeatCondition's callback (GUIScript.cpp:10235–10243): RunPyFunction("Feats",
			// "Check_<cb>", …). The port's modules stand in for Python's; an absent Feats module
			// (BG2 ships none) resolves to undefined and the binding reports "Callback failed",
			// as RunPyFunction's missing-module path does (wave-16 W16-S5-03). Two port-side
			// details: the lookup is game-aware (iwd2's Feats lives in its own directory, and the
			// flat table must not answer for it — r1992), and the resolved function is called with
			// the facade first, which is what the ported modules take where the Python reached the
			// `GemRB` module global.
			feats: new Proxy(
				{},
				{
					get: (_, name) => {
						if (typeof name !== "string") return undefined;
						const fn = resolveGUIScriptFunction("Feats", name, gameType);
						return typeof fn === "function" ? (...args) => fn(svc, ...args) : fn;
					},
				},
			),
			// core->ResetActionBar() (GUIScript.cpp:10742) for
			// Window_SetupEquipmentIcons with no equipment (wave-16 W16-S5-05).
			resetActionBar,
			/** **Port addition** — there is no `GemRB.GetFont` upstream: `core->GetFont` is
			 * C++-internal and the bindings that take a font ResRef resolve it themselves
			 * (`Control_SetFont`, GUIScript.cpp:2553–2573; the TextArea/Label constructors,
			 * :2006–2016; `SetButtonFont`, :2564). Upstream's GUI scripts never ask for a
			 * Font because they hand the *name* to a binding or to the Python
			 * `CreateLabel` helper — which this oracle does not implement at all (no
			 * binding registers it; `grep -ri createlabel` finds only a docstring). The
			 * port's label helper (`createButtonLabel`, GUIScripts/GUICommon.js) needs the
			 * resolved Font, so the facade carries Interface::GetFont
			 * (Interface.cpp:1670–1677, over the fonts.2da map). Prefer
			 * `svc.Control_SetFont(control, name)` when the script sets a control's font. */
			getFont: (ref) => guiScript.getFont(ref),
			/** **Port addition** — upstream's level-up check is the *script-layer* function
			 * `LUCommon.CanLevelUp(actor)` (LUCommon.py:80–128), not a `GemRB` binding, so the
			 * three GUI scripts that read it (`GUIREC.py:108`, `PortraitWindow.py:338`,
			 * `pst/GUIREC.py`) went through three different invented shapes and got
			 * `undefined`: the portrait's level-up icon never lit. The law itself is
			 * `core/LevelUp.js` `canLevelUp` (the LUCommon port, including the demo/IWD2/PST
			 * arms and the boot-injected GameCheck opts); this member is the bool wrapper
			 * upstream returns. */
			canLevelUp: (actor) =>
				Boolean(actor && canLevelUp(actor, gameData, classTables, levelUpCheckOpts(actor)).can),
		};
		// GUICommon.GetWindowPack (GUICommon.py:21–53) for the scripts that run against this facade
		// (MessageWindow, PartyReform, Container, GUICommonWindows:25): the same law, the same host
		// override as dialogGuiSvc (WP28-1, r2118).
		const packForFacade = () => guiHooks.windowPack?.() || GUICommonGui.windowPack(svc);
		svc.windowPack = packForFacade;
		svc.getWindowPack = packForFacade;
		// The Python module surface the C++ method table registers
		// (GUIScript.cpp:12831–13157): every binding is reachable under its own name.
		// Wave 18 W18-S5-03: four binding reads (`gs.keyMap`, `gs.runKeymapFunction`,
		// `gs.getLocalizedSoundDirectory`, `gs.closeCurrentContainer`) lived only on the
		// host-facing `guiScript` bag, one hop away, so `Button_SetHotKey(btn, "Inventory", True)`
		// and `TextArea_ListResources` were dead *through the binding*. The facade answers too;
		// the getter defers to call time because `guiScript` is declared after this factory.
		Object.assign(svc, {
			get keyMap() {
				return guiScript.keyMap;
			},
			runKeymapFunction: (moduleName, functionName, button) =>
				guiScript.runKeymapFunction(moduleName, functionName, button),
			getLocalizedSoundDirectory: (type) => guiScript.getLocalizedSoundDirectory(type),
			closeCurrentContainer: () => guiScript.closeCurrentContainer(),
			// TextArea_ListResources (GUIScript.cpp:4644–4719, `core->GetResourceDirectory`).
			getResourceDirectory: (type, profile = false) =>
				guiScript.getResourceDirectory(type, profile),
		});
		return installPythonBindings(svc);
	}

	/**
	 * The GUI ScriptEngine Interface::HandleFlags drives (Interface.cpp:889–893):
	 * LoadScript resolves a ported module by name, RunFunction calls its function
	 * with the facade services. An unported script is a logged refusal (rule 12).
	 */
	const guiScriptEngine = {
		loadScript(name) {
			if (resolveGuiScriptModule(gameType, name)) return true;
			Log(LogLevel.ERROR, "GUIScript", "LoadScript: script {} is not ported", name);
			return false;
		},
		// RunFunction(module, fn, params, report): `params` is the argument list. The port's
		// own dispatch law decides what the function receives; this used to call
		// `fn(...params)`, so a module needing the facade got the first argument in its
		// place (CHU-93). A non-list (`report` alone, Actor.cpp:5786) means no arguments.
		runFunction(moduleName, fnName, params = []) {
			const args = Array.isArray(params) ? params : [];
			return dispatchGuiScriptFunction(moduleName, fnName, gameType, guiScriptSvc(), ...args);
		},
	};
	// Game's core-> seams: GetGUIScriptEngine (death/party-reform windows, the clock,
	// the load screen), GetMusicMgr()->IsPlaying (ShouldChangeSong, Game.cpp:1585)
	// and LoadProgress (Interface.cpp:3118–3135, called by Game::LoadMap).
	game.services.guiScriptEngine = guiScriptEngine;
	setGuiScriptEngine(guiScriptEngine); // Interface::guiscript (core->GetGUIScriptEngine)
	game.services.getMusicMgr = () => getMusicMgr();
	// Game.cpp:903 — core->GetAudioDrv(): the Interface::AudioDriver store, so
	// Game::LoadMap can hand the area's reverb profile to the mixer.
	game.services.getAudioDrv = () => interfaceGetAudioDrv();
	// core->ToggleViewsEnabled (EveryoneDead, Game.cpp:1667) and core->PlayMovie (the
	// day/night transition, Game.cpp:1516).
	game.services.toggleViewsEnabled = (enabled, group) => toggleViewsEnabled(enabled, group);
	game.services.playMovie = playGameMovie;
	game.services.loadProgress = (percent) => {
		// A headless boot has no window manager and no video, so no loading screen can exist to
		// show the progress of Interface::LoadGame's four steps (:2613,2531,2593,2612). Upstream
		// always owns both; asking for the screen there would log an error per step (rule 12's
		// honest refusal for a *real* host, noise for a test one).
		if (!guiHooks.windowManager && !video) return;
		interfaceLoadProgress(percent, {
			useAsLibrary: Boolean(config.UseAsLibrary),
			winmgr: guiHooks.windowManager ?? null,
			video,
		});
	};

	/**
	 * The QF_ENTERGAME body of Interface::HandleFlags (Interface.cpp:858–884) after
	 * CloseAllWindows: the Console script, the fade reset and ConsolidateParty run
	 * here before restoring GameControl and running the Game script. The host
	 * callback prepares the uncached area for ChangeMap through the filesystem seam.
	 */
	function runEnterGame() {
		Log(LogLevel.MESSAGE, "Core", "Setting up the Console..."); // :859
		guiScriptEngine.runFunction("Console", "OnLoad"); // :860
		const wm = guiHooks.windowManager;
		if (wm) wm.fadeColor = new Color(0, 0, 0, 0); // :862 FadeColor = Color()
		game.consolidateParty(); // :865
		// StartGameControl (:867) restores the instance and GC alias after
		// HandleFlags detached it. This port retains the boot-owned control.
		startGameControl(() => coreGameControl, config.Width ?? 0, config.Height ?? 0);
		guiScriptEngine.runFunction("Game", "EnterGame"); // :868–869
		// r1708: a missing host hook no longer skips the attach below. Upstream's gamewin
		// attach (:877–881) is unconditional engine work; returning early left the control
		// registered but detached and the game window hidden.
		if (guiHooks.enterGame)
			guiHooks.enterGame(game.getFirstSelectedPC(true), runningSave !== null); // :871–878
		else
			Log(LogLevel.ERROR, "Core", "EnterGame: the host has no enterGame hook (ChangeMap skipped)");
		// Interface.cpp:876 — `gc->SetScalePercent(GetGame()->zoomLevel)`, between the ChangeMap
		// above and the game-window attach below. The EE zoom is engine state: `Game.h:264`
		// (default 100), read from the GAM with the 0 → 100 rule (`GAMImporter.cpp:146–155`) and
		// written back from the live control (`GAMImporter.cpp:837–840`). Without this line the
		// loaded zoom was never applied, so the next save recorded the control's 100 (round-39
		// SL39-F2: 175 → 100), and a reloaded game zoomed back to the default.
		coreGameControl.setScalePercent(game.zoomLevel); // :876
		// Interface.cpp:879–882 — `gamewin->AddSubviewInFrontOfView(gc)`, `SetDisabled(false)`,
		// `SetVisible(true)`, `Focus()`. Without it `gc.window` stayed null and the
		// GameControl's own event gates (GameControl.cpp:689, 1672) could not be evaluated at
		// all — the port had invented a `services.ignoreEvents` flag in their place (r1694e).
		attachGameControl();
	}

	/**
	 * Start2.NewSingle (Start2.py:124–131). GemRB.LoadGame(None) is the async
	 * campaign-template load the host awaits first (loadCampaignTemplate); this
	 * keeps the variables and schedules CharGen for the flag pump.
	 */
	function newSingle() {
		return Start2Gui.newSingle({ ...guiScriptSvc(), prepareCampaign: null });
	}

	/** HandleGUIBehaviour's dialog pump (Interface.cpp:1929–1960), once per tick. */
	function updateDialogBehaviour() {
		if (!dialogHandler) return;
		// Interface::HandleGUIBehaviour (Interface.cpp:1921–1976) canonical in
		// Interface.js; the dialog-events projection stays a host observation.
		handleGUIBehaviour(gameControl, dialogGuiBehaviourSeams());
		dialogEvents.onEvent?.({ type: "state", flags: gameControl.getDialogueFlags() });
	}
	// GameControl.cpp:2728–2739 — suppress player orders during a cutscene.
	const canIssuePlayerCommand = () => !gameControl.inCutscene() && !gameControl.inDialog();

	/**
	 * Cast-command helper (the GUI's spell-target-mode role): build the Spell
	 * action with the numeric spell id (resolveSpellNumber, GSUtils.cpp:176) and
	 * a global-ID target placeholder — the same object shape NIDSpecial3 carries
	 * (Spell's "Myself" default object would filter the target out).
	 */
	function castSpellCommand(caster, spellRef, target) {
		if (!canIssuePlayerCommand() || !script) return false;
		const num = resolveSpellNumber(spellRef);
		if (num === 0xffffffff) return false;
		const action = script.textCompiler.generateAction(`Spell(Myself,${num})`);
		if (!action) return false;
		const placeholder = script.textCompiler.generateAction("NIDSpecial3()")?.objects[1];
		if (placeholder) {
			action.objects[1] = placeholder;
			placeholder.objectFields[1] = target.getGlobalID();
		}
		caster.commandActor(action);
		return true;
	}

	/**
	 * UseItem command (the GUI's quick-item role): UseItem("<ref>",target) with a
	 * clean global-ID target object (the "Myself" default object carries filters
	 * that would reject a clicked target). Defaults to self-use (potions, buffs).
	 */
	function useItemCommand(caster, itemRef, target = null) {
		if (!script || !canIssuePlayerCommand()) return false;
		const action = script.textCompiler.generateAction(`UseItem("${itemRef}",Myself)`);
		if (!action) return false;
		const placeholder = script.textCompiler.generateAction("NIDSpecial3()")?.objects[1];
		if (placeholder) {
			action.objects[1] = placeholder;
			placeholder.objectFields[1] = (target ?? caster).getGlobalID();
		}
		caster.commandActor(action);
		return true;
	}

	/** TryToTalk (GameControl.cpp:2011–2023): the talk-target-mode command. */
	function tryToTalk(source, target) {
		if (!dialogHandler || !script || !canIssuePlayerCommand()) return;
		if (source.getStat(IE.IE_SEX) === IE.SEX_ILLUSION) return;
		if (source.fxqueue?.hasEffectWithParam?.({ name: "PuppetMarker", opcode: -1 }, 3)) return;
		source.setModal(0 /* Modal::None */);
		dialogHandler.setTarget(target); // the upstream "hack, but not so deadly"
		const action = script.textCompiler.generateActionDirect("NIDSpecial1()", target);
		if (action) source.commandActor(action);
	}

	// --- the real-time tick (GlobalTimer.cpp:119–185): fog → effects → projectiles
	// → advanceTime, the faithful order the host loop drives. ---
	const timer = new GlobalTimer({
		getMilliseconds,
		gameControl,
		game,
		// GlobalTimer.cpp:111 divides by `core->Time.ticksPerSec`, the **live** struct member
		// that ApplyMaximumFrameRate writes (Interface.cpp:473–478). Passing the constant
		// `defaultTicksPerSec` froze the clock at 15 ticks/s while the frame gate below read
		// the live value, so any "Maximum Frame Rate" above 30 ran the loop but not GameTime
		// (CLK12-1). Share the struct itself — it carries ticksPerSec/fade_default/fade_reset.
		time: timeStruct,
		windowManager: { fadeColor: { a: 0 } },
	});
	// Actions.cpp:562–572,1152–1158,2004–2015 — MoveViewPoint/Fade/ScreenShake send
	// their effects to the global timer. The script runtime must share the same timer
	// the host drives, otherwise those authored camera/fade/shake actions are no-ops.
	if (script) {
		script.runtime.timer = timer;
		// Scriptable.cpp:544 — while the screen fades, a script does one action in a tick (RTFADE-1).
		script.runtime.isFading = () => timer.isFading();
	}

	/**
	 * Interface.cpp:837 — `timer = GlobalTimer()` on every quit/exit/load/enter:
	 * the fresh timer drops the running cutscene's fade, screen shake and viewport
	 * pan before the next game starts. `GlobalTimer.reset()` re-initialises the one
	 * instance in place (GlobalTimer.js) so the shared holders (the script runtime
	 * above and the host's `eng.timer`) see the reset too.
	 */
	const resetTimer = () => timer.reset();

	/**
	 * Interface::Autopause (Interface.cpp:4074–4099) — canonical law in
	 * core/Interface.js; boot supplies the core-member seams (dictionary,
	 * displaymsg, gamectrl, game) exactly as upstream reads them.
	 */
	function autopauseImpl(flag, target) {
		return interfaceAutopause(flag, target, {
			dictionary,
			displaymsg,
			getGameControl: () => coreGameControl,
			game: gameRef.game,
		});
	}
	actorServices.autopause = autopauseImpl;
	if (script) script.runtime.autopause = autopauseImpl;

	/** Interface::SetPause (Interface.cpp:4049–4072) — canonical core/Interface.js law;
	 * this wrapper maps the host options to PF_* flags and projects the red constant
	 * through the async TLK/host seams. Shared by the host API and the script runtime. */
	// a hoisted builder, not a const: SetPause may run before this line during boot
	function pauseSeams() {
		return {
			getGameControl: () => gameControl,
			displayConstantString: (idx) => {
				prefetchString(strRefs.loadedTable ? strRefs.get(idx, null) : idx)
					.catch(() => "")
					.then(() => emitString(hcString(idx), null, { color: "red" }));
			},
		};
	}
	function setPauseImpl(on, { quiet = false, forced = false } = {}) {
		const flags = (quiet ? PauseFlags.QUIET : 0) | (forced ? PauseFlags.FORCED : 0);
		const changed = interfaceSetPause(Boolean(on), flags, pauseSeams());
		if (changed) {
			logTo(logger, LOG_LEVEL.MESSAGE, "Pause", on ? "game paused" : "game unpaused", {
				paused: Boolean(on),
				quiet,
				forced,
			});
		}
		return changed;
	}

	/** Interface::TogglePause (Interface.cpp:4040–4047) — the canonical core/Interface.js law
	 * over the same seams; a refused toggle (cutscene, dialog, no GameControl) is logged (rule 12).
	 * @returns {0|1} PauseState after the toggle */
	function togglePauseImpl() {
		const before = Boolean(gameControl?.getDialogueFlags() & DF_FREEZE_SCRIPTS);
		const state = interfaceTogglePause(pauseSeams());
		const after = state === PauseState.On;
		if (after !== before) {
			logTo(logger, LOG_LEVEL.MESSAGE, "Pause", after ? "game paused" : "game unpaused", {
				paused: after,
				toggled: true,
			});
		} else {
			logTo(
				logger,
				LOG_LEVEL.WARNING,
				"Pause",
				"TogglePause refused (no GameControl, cutscene or dialog)",
				{
					paused: after,
				},
			);
		}
		return after ? 1 : 0;
	}

	// The GUIScript module's `core` and `displaymsg` services.

	/** core->GetRumour (Interface.cpp:3549–3569) over the running game. */
	const rumourOf = (resRef) =>
		interfaceGetRumour(resRef, {
			getResourceStream: () => cache.peekDlg(resRef),
			makeDialogMgr: (rec) => (rec ? { getDialog: () => importDialog(rec, script.runtime) } : null),
			getSelectedPCSingle: (alive) => gameRef.game?.getSelectedPCSingle(alive) ?? null,
			rerandomize: () => {
				if (script?.runtime) script.runtime.randomNumValue = script.runtime.rand(); // GameScript.cpp:1882
			},
			runtime: script?.runtime,
		});
	const guiScript = {
		...scriptCoreSeams,
		hasFeature: hf,
		displaymsg,
		applySpell: (ref, target, caster, level) =>
			actorServices.applySpell(ref, target, caster, level),
		log: (msg) => logTo(logger, LOG_LEVEL.MESSAGE, "GUIScript", msg),
		// the inventory entry points (DragItem … SetItemIcon, GUIScript.cpp)
		gameData,
		getGame: () => gameRef.game,
		// Control_SetFont (GUIScript.cpp:2553–2573) also runs through svc.gs.
		getFont: (ref) => getFont(ref) ?? cache.peekBamFont?.(ref) ?? null,
		/** GemRB.GetString (GUIScript.cpp:4054 area) — `PARSE_ARGS(args, "O|i")` with
		 * `flags = 0`, then `core->GetString(strref, STRING_FLAGS(flags))`
		 * (Interface.cpp:1354–1373). The flag word is *not* optional upstream: NONE is what
		 * lets the core apply the dictionary's "Strref On" and the ALL_STRINGS_TAGGED
		 * feature (Interface.cpp:1359–1367). The seam used to drop the argument entirely, so
		 * the core received `undefined` and, on a game without ALL_STRINGS_TAGGED, computed
		 * `flags | undefined` — a NaN flag word that silently lost "Strref On". */
		getString: (ref, flags = STRING_FLAGS.NONE) => getString(ref, flags),
		setCurrentContainer,
		/** Interface::GetCurrentContainer/CloseCurrentContainer (Interface.cpp:3480–3495)
		 * for the ported Container.py bindings (PartyID 0 = the current container). */
		getCurrentContainer: () => interfaceGetCurrentContainer(),
		closeCurrentContainer,
		// EffectQueue::ResolveEffect (EffectQueue.cpp:2268–2272) — the GUI scripts resolve
		// named EffectRefs (fx_learn_spell_ref, GUIScript.cpp:102, 9181) through the
		// opcode registry, exactly as the C++ plugin's Globals singleton does.
		resolveEffect: (ref) => registry.resolveEffect(ref),
		/** Interface::GetResourceDirectory (Interface.cpp:2272–2310) — the GUI
		 * TextArea_ListResources seam (GUIScript.cpp:4637–4712). */
		getResourceDirectory: (type, profile = false) =>
			getResourceDirectory(
				{ config: characterConfig, hasFeature: hf, userProfilePath },
				type,
				profile,
			),
		getLocalizedSoundDirectory: (type) =>
			getResourceDirectory(
				{ config: characterConfig, hasFeature: hf, userProfilePath },
				type,
				false,
				true,
			),
		/** GemRB.PlaySound (GUIScript.cpp:3753–3778) — the named channel builds its preset
		 * with `ConfigPresetScreenAction(channel)` (or `ConfigPresetByChannel` when a position
		 * is given) and plays through **Play**, not the speech source. The port ran the speech
		 * source with the Dialog preset and handed the raw object into a channel-name
		 * parameter, so the channel volume collapsed to the `>= COUNT` fallback (AUD-F1, P2,
		 * r2111: measured 89 vs the oracle's 128 at Volume Voices=70). */
		playSound: (ref, channel, pos = null) => {
			let config = audioSettings.configPresetScreenAction(SFXChannel.GUI);
			if (channel) {
				const index = getChannelByName(channel);
				config =
					pos && (pos.x || pos.y)
						? audioSettings.configPresetByChannel(index, pos)
						: audioSettings.configPresetScreenAction(index);
			}
			return audioSvc.playback.play(ref, config);
		},
		// Interface::WriteCharacter (Interface.cpp:3778–3809); the host may redirect
		// the user-profile dir and the file write (platform filesystem boundary).
		writeCharacter: writeCharacterExport,
		setToken: setTokenSeam,
		/** GemRB.GetVar (GUIScript.cpp:4054–4075) / SetVar (GUIScript.cpp:3956–3977) — the GUI
		 * variable dictionary controls bind to. Python None round-trips through
		 * the `Py_NoneAsInt` magic (GUIScript.cpp:3925): SetVar(None) stores
		 * -12345 and GetVar answers None (null) for it or a missing key. */
		getVar: (name) => {
			const value = dictionary.get(String(name));
			return value === undefined || value === PY_NONE_AS_INT ? null : value;
		},
		setVar: (name, value) => {
			dictionary.set(
				String(name),
				value === null || value === undefined ? PY_NONE_AS_INT : Number(value) | 0,
			);
			refreshActorConfig();
		},
		/** GemRB.SetGlobal (GUIScript.cpp:4128–4155) — write a script variable in an explicit
		 * scope: GLOBAL (and KAPUTZ/area names) need no sender, LOCALS/MYAREA resolve the
		 * GameControl's last actor or the current area exactly like the binding, and a missing
		 * runtime is a logged refusal (rule 12). */
		setGlobal: (name, context, value) => {
			const variables = script?.runtime?.variables ?? null;
			if (!variables?.setVariable) {
				Log(LogLevel.ERROR, "GUIScript", "SetGlobal: no script runtime for {}", name);
				return null;
			}
			const ctx = String(context ?? "");
			let sender = null;
			if (ctx === "MYAREA" || ctx === "LOCALS") {
				sender = coreGameControl?.getLastActor?.() ?? game?.getCurrentArea?.() ?? null;
				if (!sender) {
					Log(LogLevel.ERROR, "GUIScript", "SetGlobal: no sender for {} {}", ctx, name);
					return null;
				}
			}
			variables.setVariable(sender, String(name), Number(value) | 0, ctx);
			return null;
		},
		/** GemRB.GetGameVar (GUIScript.cpp:4176–4184) — GLOBAL game variables. */
		getGameVar: (name) => (gameRef.game?.getGlobal(String(name).toUpperCase(), 0) ?? 0) >>> 0,
		// GemRB.GetGameTime (GUIScript.cpp:4793–4800) is SECONDS: GameTime divided by
		// core->Time.defaultTicksPerSec. The internal fx/effect services keep the raw tick
		// count (their consumers compare ticks), so only the GUI binding converts.
		getGameTime: () =>
			Math.trunc((gameRef.game?.gameTime ?? 0) / (timeStruct.defaultTicksPerSec || 15)),
		/** The journal bindings (GUIScript.cpp:5003–5139). New user text is
		 * allocated through core->GetNextStrRef + UpdateString, i.e. the TLK
		 * override table. */
		getJournalSize: (chapter, section = -1) => getJournalSize(gameRef.game, chapter, section),
		getJournalEntry: (chapter, index, section = -1) =>
			getJournalEntry(gameRef.game, chapter, index, section),
		setJournalEntry: (refOrText, section = -1, chapter = -1, feedback = ieStrRef.INVALID) =>
			setJournalEntry(gameRef.game, refOrText, section, chapter, feedback, (text) =>
				tlkImporter.updateString(ieStrRef.INVALID, text),
			),
		updateJournalNote: (ref, chapter, text) =>
			updateJournalNote(gameRef.game, ref, chapter, text, (strRef, content) =>
				tlkImporter.updateString(strRef, content),
			),
		getPalette16: (idx) => palettes16At(idx)?.colors ?? null,
		setEventFlag: (flag) => {
			setEventFlag(flag);
		},
		/** GemRB.RestParty (GUIScript.cpp:11617–11655) — the dict the Rest button's
		 * law consumes (MenuWindow.py:315–333): check first, return { Error, ErrorMsg,
		 * Cutscene }. ErrorMsg is a StrRef; the caller displays it. */
		restParty: (flags, dream, hp) => restPartyScript(flags, dream, hp),
		runRestScripts: () => guiRunRestScripts(guiScript),
		/** GemRB.DisplayString (GUIScript.cpp:12072–12087): strref + Color → the
		 * message window with STRING_FLAGS::SOUND (:12084), the colour arriving
		 * through ColorFromPy (PythonConversions.cpp:16–39; the ported scripts hold
		 * Color constants, MenuWindow.py:331 passes ColorRed). */
		displayString: (ref, color) => displaymsg.displayStringRef(ref, color, STRING_FLAGS.SOUND),
		/** Interface::GetKeyMap (Interface.h:492) — the installation keymap the
		 * GUIScripts' SetHotKey(name) resolves (GUIScript.cpp:2973). Declared below;
		 * the getter runs only after boot. */
		get keyMap() {
			return keyMap;
		},
		/** The GUIScript-side RunFunction: SetHotKey(name) repointed a button's
		 * OnPress at its keymap function (GUIScript.cpp:2987–2997), so clicking the
		 * button runs the same row the key does. */
		runKeymapFunction: (moduleName, functionName, button) =>
			runKeymapFunction(moduleName, functionName, button),
	};

	// GUICommon.py:18 — importing the GUI script layer runs CommonTables.Load()
	// once; booting the GUI facade is the engine's equivalent moment (r1069).
	loadCommonTables({
		loadTable: (name, silent) => gameData.loadTable(name, silent),
		hasResource: (name, type, silent = true) => guiHasResource(gameData, name, type, silent),
		gameType,
	});

	/** GemRB_RestParty (GUIScript.cpp:11617–11655) lives in the GUIScript plugin
	 * (one canonical home, rule 4): the boot facade only hands it its own facade
	 * object, so this seam and the GUI scripts' \`svc.RestParty\` return the same
	 * { Error, ErrorMsg(strRef), Cutscene } dict. */
	function restPartyScript(flags, dream, hp) {
		return guiRestParty(guiScript, flags, dream, hp);
	}

	/** Interface::HandleEvents (Interface.cpp:716–806) canonical in Interface.js.
	 * The interim host projects SelectionChanged/UpdateActionsWindow through
	 * guiHooks until the CHU windows and GUI scripts land (rule 13 seam: the
	 * window-gated canonical calls still run — the seam reports the host's
	 * projection as the window's presence). */
	function handleEventsLoop() {
		handleEvents({
			game,
			gameControl: coreGameControl,
			runGUI: (module, fn) => {
				// Interface.cpp:773–776 EF_OPENSTORE → GUISTORE.OpenStoreWindow. The host's
				// barter pane subscribes to the engine's dispatch instead of replacing it
				// (w9-UI-4 — the flag path is canonical, this is a projection).
				if (module === "GUISTORE" && fn === "OpenStoreWindow") {
					const store = interfaceGetCurrentStore();
					if (store) {
						// Deviation (decisions.md r1690): upstream's OpenStoreWindow reads the
						// store through the *synchronous* `GemRB.GetStore()` (GUISTORE.py:195)
						// in the same tick EF_OPENSTORE fires. The port's store session needs an
						// async item prefetch (host filesystem), so no session can exist yet —
						// calling the module here only logged "no store session on svc" and then
						// the host opened the same pane a tick later anyway. The async
						// continuation IS the ported OpenStoreWindow call:
						// storeEvents.onOpen → apps/game hud.openStore → eng.openStoreWindow.
						logTo(
							logger,
							LOG_LEVEL.DEBUG,
							"Store",
							`OpenStoreWindow(${store.Name}) deferred to the async store open`,
							{ store: store.Name },
						);
						storeEvents.onOpen?.(store.Name);
						return;
					}
				}
				if (
					module === "GUICommonWindows" &&
					fn === "SelectionChanged" &&
					guiHooks.selectionChanged
				) {
					guiHooks.selectionChanged();
					return;
				}
				if (
					module === "ActionsWindow" &&
					fn === "UpdateActionsWindow" &&
					guiHooks.updateActionBar
				) {
					guiHooks.updateActionBar();
					return;
				}
				runGUIScript(module, fn);
			},
			getWindow: (idx, name) => {
				// Interface.cpp:728–744 tests scripting aliases such as PORTWIN.
				const manager = guiHooks.windowManager;
				const win = manager
					? (getScriptWindow(idx, name, manager) ?? manager.getWindow?.(idx, name))
					: null;
				if (win) return win;
				if (name === "ACTWIN" && guiHooks.updateActionBar) return { interim: true };
				return null;
			},
			// EF_TEXTSCREEN (Interface.cpp:805–806) — the text screen ends a cutscene-style
			// cursor suppression: `winmgr->SetCursorFeedback(config.MouseFeedback)`.
			cursorFeedback: (feedback) => {
				const wm = guiHooks.windowManager ?? null;
				if (!wm?.setCursorFeedback) {
					logger.warning("GUI", "TextScreen: no window manager for the cursor feedback");
					return;
				}
				wm.setCursorFeedback(feedback);
			},
		});
	}

	// GemRB runs timers and the game on one clock (GetMilliseconds); install it so
	// Timer.h:26–29 fire dates and MainLoop sweep agree (port DI seam).
	setTimerClock(getMilliseconds);

	/** Interface.cpp:1030–1084 — one canonical Main frame: timers, flag drain,
	 * events + GUI behaviour, tick-gated GameLoop, color-cycle sync. */
	const frameState = { lastGameUpdate: 0, now: undefined };
	/**
	 * Interface::Main (Interface.cpp:996–1082) before StartGameControl (Interface.cpp:701–710):
	 * the same frame — timer sweep, HandleFlags drain, GameLoop — with no
	 * GameControl, so HandleEvents/HandleGUIBehaviour are skipped and GSUpdate
	 * runs without script updates. Character generation runs on this loop.
	 */
	function updatePregameLoop() {
		mainLoopFrame({
			moviePending: () => pendingMovie !== null,
			getMilliseconds,
			gameControl: null,
			flagsSeams: {
				game,
				loadGame: pumpLoadGame,
				quitGame: pumpQuitGame,
				closeAllWindows: pumpCloseWindows,
				enterGame: runEnterGame,
				loadFailed: guiHooks.entryFailed,
				resetTimer,
				guiscript: guiScriptEngine,
			},
			gameLoopSeams: { game, gameControl: null, timer },
			time: { ticksPerSec: timeStruct.ticksPerSec ?? timeStruct.defaultTicksPerSec },
			lastGameUpdate: frameState.lastGameUpdate,
			frameClock: frameState, // the tick writes its own Interface.cpp:1054 sample back
		});
		return getQuitFlag() !== QuitFlags.KILL;
	}

	function updateGameLoop() {
		const advanced = mainLoopFrame({
			moviePending: () => pendingMovie !== null,
			getMilliseconds,
			gameControl,
			handleEvents: handleEventsLoop,
			flagsSeams: {
				game,
				loadGame: pumpLoadGame,
				quitGame: pumpQuitGame,
				closeAllWindows: pumpCloseWindows,
				enterGame: runEnterGame,
				resetTimer,
				guiscript: guiScriptEngine, // Interface.cpp:889–893
				// The in-game load needs the same failure boundary the pre-game one has: the
				// host must hear that a mid-session load died (PR57-1), not just the console.
				loadFailed: guiHooks.entryFailed,
			},
			guiSeams: dialogGuiBehaviourSeams(),
			gameLoopSeams: { game, gameControl, timer },
			time: { ticksPerSec: timeStruct.ticksPerSec ?? timeStruct.defaultTicksPerSec },
			// Interface.cpp:1063 lastGameUpdate = time when the tick fired
			lastGameUpdate: frameState.lastGameUpdate,
			frameClock: frameState, // the tick writes its own Interface.cpp:1054 sample back
		});
		// AmbientMgr::Play (:159–169) runs as a thread upstream; JS hosts tick it
		// from the frame loop instead (deviation r1188 — same Tick law).
		getAmbientManager()?.tick(getMilliseconds());
		// MusicLoop::Loop (MusicLoop.cpp:85–113) — threaded upstream; same
		// frame-driven deviation (r1190), pacing kept inside tick().
		getMusicLoop()?.tick(getMilliseconds());
		// Port addition (mechanics/runtime/logging.md): the per-tick trace for the loop category.
		// Guarded so a muted loop category costs one comparison per tick.
		if (logger.isEnabled?.(LOG_LEVEL.DEBUG, "loop"))
			logger.event(
				LOG_LEVEL.DEBUG,
				"Loop",
				{ gameTime: game.gameTime, advanced },
				"tick {}{}",
				game.gameTime,
				advanced ? "" : " (frozen)",
			);
		return advanced;
	}

	/**
	 * Create a player-character actor via the ported chargen numeric laws: the
	 * charbase.cre template (CharGen.py:20 CreatePlayer) + class/level/abilities,
	 * then CharGenEnd.py's stat setup (THAC0/saves/HP/lore/gold/APR from the real
	 * tables) + class abilities + a starting kit. InitStatsOnLoad afterwards adds
	 * the CON HP adjustment (GetHpAdjustment) and derives the movement rate.
	 * `hp` is an optional override for harnesses; the host lets the rules derive it.
	 */
	function createPartyMember({
		classId = 2,
		level = 7,
		sex = 1,
		race = 1,
		animId = 0x6000,
		hp = null,
		abilities = {},
		name = "",
		campaign = {},
		alignment = null,
		items = null,
		spells = null,
		script = "",
	} = {}) {
		// the charbase template carries THAC0 20 / saves 20 / the voodoo ranges
		const actor =
			importCreature(cache.peekCreature("CHARBASE"), actorServices) ?? new Actor(actorServices);
		const b = actor.BaseStats;
		b[IE.IE_STR] = abilities.str ?? 16;
		b[IE.IE_STREXTRA] = abilities.strextra ?? 0;
		b[IE.IE_DEX] = abilities.dex ?? 14;
		b[IE.IE_CON] = abilities.con ?? 15;
		b[IE.IE_INT] = abilities.int ?? 10;
		b[IE.IE_WIS] = abilities.wis ?? 10;
		b[IE.IE_CHR] = abilities.chr ?? 10;
		b[IE.IE_RACE] = race;
		// GUICG3 stores the picked ALIGNMNT value; null keeps the charbase template's.
		if (alignment != null) b[IE.IE_ALIGNMENT] = alignment;
		b[IE.IE_CLASS] = classId;
		b[IE.IE_SEX] = sex;
		b[IE.IE_LEVEL] = level;
		// A multiclass member carries one level stat per class (LUCommon.py:_SetupLevels reads
		// IE_LEVEL/IE_LEVEL2/IE_LEVEL3 by class-name order, CharGen.js:534–557). The CHARBASE
		// template ships IE_LEVEL2/IE_LEVEL3 at 1, so a "level 5" fighter/thief used to answer
		// 5/1 and every per-class law (SetupHP/saves/thaco/lore, CanLevelUp) read a character
		// nobody could have — found r2216 while comparing the two Setup* families.
		for (const stat of classTables.levelStats?.[classId - 1] ?? []) {
			if (stat) b[stat] = level;
		}
		b[IE.IE_ANIMATION_ID] = animId;
		actor.Modified = statArray(MAX_STATS, b);
		actor.scriptName = name;
		// CharGenEnd.py:95–97 and GUIScript.cpp:5515–5527 set both display names
		// when naming the PC. WriteChrHeader exports the short name (CREImporter.cpp:545–547).
		if (name) actor.setName(name, 0);
		actor.setMCFlag(IE.MC_EXPORTABLE, BitOp.OR);
		// the protagonist dialog (GAM/char-gen supply the real one later)
		actor.setDialog("PLAYER1");
		// CustomizeChar (bg2/CharGenEnd.py:103–110): use the standard biography
		// for a newly created character without a custom BIO token.
		// GameCheck.IsBG2OrEE (GameCheck.py:39–40) — the one home for the family test.
		if (guiGameFamilyFlags().isBG2OrEE || guiGameFamilyFlags().isBGEE)
			actor.StrRefs[Verbal.Bio] = defaultBiographyRef(guiFamilyFlagsProbe());
		// the spellbook comes from the Actor ctor (Actor.h:478 by-value member);
		// chargen sets the caster slots below.
		// CharGenEnd.py:34–77 — the rule-derived stats (APR/saves/THAC0/lore/HP/gold/CLAB)
		// This harness supplies its level explicitly; canonical chargen derives it from starting XP.
		finishChargen(actor, gameData, classTables, {
			...campaign,
			deriveLevels: false,
			// GameCheck.IsAnyEE for SetupHP's kit hpclass row, GameCheck.IsBG1 for its
			// chargen roll gate — asked of the ported module, not re-derived here.
			isAnyEE: guiGameFamilyFlags().isAnyEE,
			isBG1: guiGameFamilyFlags().isBG1,
		});
		// starting spells — demo-verified resrefs (the CLAB GA_ cells / priest
		// auto-learn list are the upstream source; documented deviation, like sim)
		const startSpells =
			spells ??
			(classId === 1 ? ["SPWI112", "SPWI114"] : classId === 3 ? ["SPPR101", "SPPR103"] : []);
		for (const ref of startSpells) {
			const spl = gameData.getSpell(ref, true);
			if (spl) actor.spellbook.learnSpell(spl, 1 /* memorize usable */);
			else logger.warning("Boot", "createPartyMember: spell {} not found for {}", ref, name);
		}
		if (hp != null) {
			b[IE.IE_HITPOINTS] = hp;
			b[IE.IE_MAXHITPOINTS] = hp;
		}
		// starting kit — demo-verified resrefs (the CLAB starting-items column is
		// not on the demo disc; documented deviation, same kit as sim/chargen.js).
		// GameData.cpp:100–104 and Game.cpp:438–440 create PCStats before the
		// GUI adds starting items. EquipItem needs it to record the weapon mapping.
		actor.createStats();
		// SetPersistent (Actor.cpp:5793–5814) opens the four weapon slots, and CreateDerivedStats
		// closes those the class lacks. This actor joins only after it has its gear.
		for (let i = 0; i < 4; i++)
			actor.setupQuickSlot(16 /* ACT_WEAPON1 */ + i, Inventory.getWeaponSlotFromQuick(i), 0);
		actor.weapSlotCount = actorServices.numWeaponSlots?.[actor.getActiveClass()] ?? 0;
		actor.reinitQuickSlots();
		// charbase's eqslot points at an empty weapon slot; reset to unequipped so
		// AddSlotItem→EquipItem actually equips (and applies equipping effects).
		actor.inventory.setEquipped(IW_NO_EQUIPPED, 0);
		if (items) {
			// Starting gear by the chargen law (CharGenEnd.py:170–227 GiveEquipment's rows):
			// the free slots of each item's kind, the item's usability per slot, CreateItem.
			// `slot` names a SLOT_* kind (Inventory.js SLOT); omitted means the inventory.
			const svc = guiScriptSvc();
			const state = { exclusion: 0 };
			for (const { ref, slot, count = 0 } of items) {
				const type = slot ? SLOT[slot] : -1;
				if (type === undefined) {
					logger.warning("Boot", "createPartyMember: unknown slot kind {} for {}", slot, ref);
					continue;
				}
				if (
					!CharGenEndGui.giveStartingItem(actor, type, count ? `${ref},${count}` : ref, svc, state)
				)
					logger.warning("Boot", "createPartyMember: {} not given to {}", ref, name);
			}
			actor.inventory.equipBestWeapon(1 /* EQUIP_MELEE */);
		} else {
			addDefaultPartyKit(actor, classId);
		}
		// GemRB.SetPlayerScript (GUIScript.cpp:6253–6263): the record screen's party-AI
		// script choice, SetScript(ref, SCR_CLASS, true) — a .BS at AI_SCRIPT_LEVEL.
		if (script) actor.setScript(script, SCR.CLASS, true);
		actor.initStatsOnLoad();
		actor.refreshEffectsNow();
		return actor;
	}

	/** The harness's default starting kit for createPartyMember (see its notes). */
	function addDefaultPartyKit(actor, classId) {
		const kit = classId === 1 ? ["SW1H01", "POTN08"] : ["SW1H01", "LEAT01", "POTN08"];
		for (const ref of kit) {
			const slot =
				ref === "SW1H01"
					? Inventory.getWeaponSlot()
					: ref === "LEAT01"
						? Inventory.getArmorSlot()
						: Inventory.getInventorySlot();
			// -1 charges → the item's default (potions/scrolls need their 1 charge;
			// weapons/armor carry 0). POTN54 (the old kit potion) has no ability
			// headers on the demo disc — POTN08 is the usable Potion of Healing.
			actor.inventory.addSlotItemRes(ref, slot, ref.startsWith("POTN") ? -1 : 0, 0, 0);
		}
		// the fighter also carries a Scroll of Acid Resistance (self-use demo item)
		if (classId === 2)
			actor.inventory.addSlotItemRes("SCRL03", Inventory.getInventorySlot() + 1, -1, 0, 0);
		actor.inventory.equipBestWeapon(1 /* EQUIP_MELEE */);
	}

	// GameControl.cpp:2026–2066, Actions.cpp:5827–5890. The panel opens
	// only when UseContainer finishes its approach and lock/trap checks.
	function clickContainer(container, actor) {
		if (
			!script ||
			!actor ||
			!game.pcs.includes(actor) ||
			!canIssuePlayerCommand() ||
			!game.getCurrentArea()?.tileMap?.getContainers().includes(container)
		)
			return;
		coreGameControl.handleContainer(container, actor);
	}

	function canAccessContainer(actor, container) {
		return Boolean(
			interfaceGetUseContainer() &&
				getCurrentContainer(actor) === container &&
				canIssuePlayerCommand() &&
				personalDistanceScriptables(actor, container) <= script.runtime.maxOperatingDistance,
		);
	}

	/** GameControl.cpp:2101–2168: execute a clicked ST_TRIGGER's script. */
	function clickInfoPoint(info, actor) {
		if (!script || !info || !actor || info.Type !== ScriptableType.ST_TRIGGER) return false;
		if (actor.getStat(IE.IE_SEX) === 7 /* SEX_ILLUSION */) return false;
		// GameControl.cpp:2127: show the region's authored text on click.
		displayScriptString(info, info.StrRef);
		if (
			info.Scripts[0] &&
			!(info.Flags & TRAP.DEACTIVATED) &&
			!(gameControl.getDialogueFlags() & DF_FREEZE_SCRIPTS)
		) {
			info.addTrigger(new TriggerEntry(TRIGGER.clicked, actor.getGlobalID()));
			actor.objects.LastMarked = info.getGlobalID();
			info.executeScript(1);
			info.processActions(script.runtime);
		}
		if (info.getUsePoint()) {
			const action = script.textCompiler.generateAction(
				`TriggerWalkTo(${JSON.stringify(info.getScriptName())})`,
			);
			if (action) actor.commandActor(action);
		}
		emitDebugEvent({ type: "region-click", region: info, actor });
		return true;
	}

	/**
	 * GAMImporter::GetActor (GAMImporter.cpp:460–467): a member is read with their party slot, which
	 * picks the file type of their AI script (CREImporter.cpp:736). Read without it, every member
	 * lost the script on each load, and party AI did nothing for them (SAVEAI-1).
	 */
	function loadGamActors(records, label, isInParty) {
		return Promise.all(
			records.map(async (record) => {
				try {
					const parsed = record.embeddedCre
						? await cache.prefetchCreatureDependencies(
								parseCre({ name: record.creResRef || "GAM creature", bytes: record.embeddedCre }),
							)
						: await cache.prefetchCreature(record.creResRef);
					const inParty = isInParty ? (record.partyOrder + 1) & 0xff : 0;
					const options = { deferItemExpiry: true, inParty };
					const actor = parsed && importCreature(parsed, actorServices, options);
					if (!actor) throw new Error("CRE resource missing or invalid");
					return actor;
				} catch (err) {
					throw new Error(
						`${label} creature ${record.creResRef} could not be loaded: ${err?.message ?? err}`,
						{ cause: err },
					);
				}
			}),
		);
	}

	async function prepareNpcReplacements(actors) {
		// CheckForReplacementActor (Game.cpp:910–955) swaps a low-level NPC for the
		// npclevel.2da row entry when its area is first loaded. Creature reads are
		// synchronous there, so prefetch each matching NPC's candidate resources.
		const replacements = new Set();
		for (const actor of actors) {
			const name = actor?.getScriptName?.() ?? "";
			const row = game.npclevels.find((nl) => name.toLowerCase().startsWith(nl[0].toLowerCase()));
			for (const ref of row?.slice(1) ?? []) if (ref && ref !== "****") replacements.add(ref);
		}
		await Promise.allSettled([...replacements].map((ref) => cache.prefetchCreature(ref)));
	}

	// GAMImporter.cpp:53–64 — "GAMEV1.1" is shared by IWD/PST/ToTSC, so the feature table picks the
	// header layout; the EE suffix is the HAS_EE_EFFECTS gate at :146–155.
	const gamOptions = {
		encoding: textEncodingLabel(),
		enhancedEdition, // the same One EE flag the aux options above use
		hasFeature: hf,
	};
	// Interface.cpp:485–489 — `GameNameResRef` is INIConfig *with its extension chopped*
	// ("torment.ini" → "torment"), i.e. the base name of every GAM/SAV/BMP the save layer
	// writes (Interface.cpp:2546, :3832) and what SaveGameIterator names its slots after
	// (SaveGameIterator.cpp:233–238,339,446). The port hard-coded "BALDUR"/"baldur" in a
	// shared path, so IWD2 lost its base GAM and PST wrote baldur.gam (found-issues
	// PST-SAVE-3).
	const gameNameResRef = saveBaseName(getINIConfig(), config.gameName);
	const saveGames = new SaveGameIterator({
		prefix: gameNameResRef.toLowerCase(),
		get worldMapName() {
			return getWorldMapNames();
		},
		enhancedEdition: gamOptions.enhancedEdition,
		time: timeStruct,
		tokens: tokenDictionary,
		// SaveGameIterator.cpp:267,323,558,679 — every slot path is
		// `PathJoin(core->config.SavePath, SaveDir())`. The bag carried no root, so all four
		// sites read `""` and saves landed in a bare relative `save/` regardless of the
		// configured Save Path (wave 19 W19-S2-01).
		savePath: config.SavePath ?? "",
		getString,
		getStringReference: (ref) => strRefs.get(ref),
	});
	// Interface::sgIterator canonical store (Interface.cpp:1988–1992 GetSaveGameIterator)
	setSaveGameIterator(saveGames);
	// the archive of the running save; CompressSave copies its entries the cache doesn't replace
	let runningSave = null;
	// The resource source a loaded SAV was extracted into (one per load, see resetForLoad).
	let saveSource = null;
	const logAs = (level, owner, message) =>
		logTo(logger, parseLogLevel(level, LOG_LEVEL.MESSAGE), owner, message);
	/** Game.cpp:815–819 and SaveGameIterator.cpp:390–396 share Interface::SwapoutArea. */
	function writeCachedArea(map) {
		const result = swapoutArea(map, { log: logAs, hasFeature: hf });
		cache.forgetParsed(map.getScriptRef(), "are");
		return result;
	}
	/** The writers DoSaveGame runs (SaveGameIterator.cpp:385–446). */
	const saveServices = () => ({
		game,
		gameNameResRef,
		cachePath: CachePath,
		hasEEEffects: gamOptions.enhancedEdition,
		swapoutArea: writeCachedArea,
		saveAllStores: () => gameData.saveAllStores(),
		writeWorldMap: (folder) =>
			writeWorldMap(folder, {
				worldmap: getWorldMap(), // Interface.cpp:3845–3882 reads the same store UpdateWorldMap replaces.
				worldMapName: getWorldMapNames(),
				log: logAs,
			}),
		compressSave: (folder, overrideRunning) =>
			compressSave(folder, overrideRunning, {
				gameNameResRef,
				compression,
				runningSave,
				saveGameAREExtractor: game.services.saveGameAREExtractor,
				serializeAux: () => tlkImporter.overrideTlk?.serializeAux() ?? [],
				savedExtension, // canonical Interface.js (Interface.cpp:3057–3072)
				getMilliseconds,
				log: logAs,
			}),
		writeGame: (folder) => {
			const screen = engineScreenSize();
			return writeGame(folder, game, {
				gameNameResRef,
				hasEEEffects: gamOptions.enhancedEdition,
				scalePercent: coreGameControl.getScalePercent(),
				width: screen.width,
				height: screen.height,
				hasFeature: hf,
				// PutActor's IWD/IWD2 name limb, core->GetMBString (GAMImporter.cpp:983–985)
				getMBString: (strref) => getString(strref, STRING_FLAGS.STRREFOFF),
				log: logAs,
			});
		},
	});
	Object.assign(saveGames.services, {
		canSave: () =>
			canSave({
				gameControl,
				game,
				currentStore: script?.runtime.getCurrentStore?.(),
				displayMessage: displaymsg,
				actionFlags: script?.runtime.actionFlags,
			}),
		loadTable: (name, silent) => gameData.loadTable(name, silent),
		displayMsgCentered: (ref) => displaymsg.displayMsgCentered(ref, FT.ANY, GUIColors.XPCHANGE),
		doSaveGame: (path, overrideRunning, preview) =>
			doSaveGame(path, overrideRunning, preview, saveServices()),
	});
	// Actions.cpp:6222–6240 and Map.cpp:268–277 save before continuing. The host
	// invokes the writer synchronously and can persist the resulting files later.
	// Hosts without a save target leave automatic writes disabled.
	let onSaveRequested = null;
	const saveGameSlot = (
		index,
		preview = null,
		{ displaySuccess = true, multipleQuickSaves = false } = {},
	) => saveGames.createSaveGameAtIndex(index, preview, displaySuccess, multipleQuickSaves);
	const requestSaveGame = (slot, kind = "autosave") => {
		onSaveRequested?.((preview = null, { displaySuccess = true } = {}) => {
			if (typeof slot === "number") {
				const multipleQuickSaves = kind === "quicksave" && Boolean(config.MultipleQuickSaves);
				return saveGameSlot(slot, preview, { displaySuccess, multipleQuickSaves });
			}
			return saveGames.createSaveGame(
				saveGames.getSaveGame(slot),
				slot,
				preview,
				false,
				displaySuccess,
			);
		}, kind);
	};
	if (script) script.runtime.requestSaveGame = requestSaveGame;
	game.services.autosaveTravel = () => requestSaveGame(0);

	// Interface.cpp:572–606 — Party.ini (HAS_PARTY_INI, iwd2), beast.ini + quests.ini
	// (HAS_BEASTS_INI, pst), read from GamePath into the canonical INIparty/INIbeasts/
	// INIquests homes (Interface.h:463–474). BG2 ships none of these → the getters stay null.
	const readGamePathIni = (name) => {
		const stream = FileStream.openFile(name);
		if (!stream) return null;
		try {
			const bytes = stream.read(stream.size);
			return bytes instanceof Uint8Array
				? parseIni(new TextDecoder("windows-1252").decode(bytes))
				: null;
		} finally {
			stream.close();
		}
	};
	if (hf(GFFlags.HAS_PARTY_INI)) {
		logTo(logger, LOG_LEVEL.MESSAGE, "Core", "Loading precreated teams setup..."); // :575
		const ini = readGamePathIni("Party.ini");
		if (ini) setPartyIni(ini);
		else {
			logTo(logger, LOG_LEVEL.ERROR, "Core", "Failed to load precreated teams."); // :581
			logTo(
				logger,
				LOG_LEVEL.ERROR,
				"Core",
				"It seems you did not install iwd2 fully, expect problems!",
			); // :582
		}
	}
	if (hf(GFFlags.HAS_BEASTS_INI)) {
		logTo(logger, LOG_LEVEL.MESSAGE, "Core", "Loading beasts definition File..."); // :591
		const beast = readGamePathIni("beast.ini");
		if (beast) setBeastsIni(beast);
		else logTo(logger, LOG_LEVEL.WARNING, "Core", "Failed to load beast definitions."); // :597
		logTo(logger, LOG_LEVEL.MESSAGE, "Core", "Loading quests definition File..."); // :600
		const quests = readGamePathIni("quests.ini");
		if (quests) setQuestsIni(quests);
		else logTo(logger, LOG_LEVEL.WARNING, "Core", "Failed to load quest definitions."); // :606
	}

	// Interface.cpp:635–639 and KeyMap.cpp:20–27: the installation's keymap.ini
	// takes precedence over the unhardcoded resource.
	const keyMap = new KeyMap({
		loadTable: (name) => gameData.loadTable(name, true),
		getIniLines(name) {
			const stream = FileStream.openFile(name);
			if (!stream) {
				const fallback = scheduler.getTextSync(name, extToType("ini"));
				return fallback ? fallback.split(/\r\n?|\n/u) : null;
			}
			try {
				const bytes = stream.read(stream.size);
				return bytes instanceof Uint8Array
					? new TextDecoder("windows-1252").decode(bytes).split(/\r\n?|\n/u)
					: null;
			} finally {
				stream.close();
			}
		},
		runFunction(moduleName, functionName, button = null) {
			runKeymapFunction(moduleName, functionName, button);
		},
	});
	// Interface.cpp:637–640 — a failed keymap init logs upstream's warning
	const keymapOk = keyMap.initializeKeyMap("keymap.ini", "keymap");
	if (!keymapOk) logTo(logger, LOG_LEVEL.WARNING, "Core", "Failed to initialize keymaps."); // :639
	// Port addition (ASSIGNKEYS-1): the keys the player changed go over the keymap's own. All are
	// freed first, so two rows that traded keys do not take them from each other.
	const changedKeys = [...dictionary.keys()].filter((key) => key.startsWith(KEY_SETTING));
	for (const key of changedKeys) keyMap.assign(key.slice(KEY_SETTING.length), 0);
	for (const key of changedKeys) {
		const code = Number(dictionary.get(key)) | 0;
		if (code) keyMap.assign(key.slice(KEY_SETTING.length), code);
	}
	const binding = keyMap.lookupFunction("quick_save");
	const quickSaveKey =
		binding?.moduleName === "GUISAVE" &&
		binding?.function === "QuickSavePressed" &&
		binding.group === 0
			? binding.key
			: null;
	/** The keymap row's module function (KeyMap::ResolveName → Interface's script
	 * dispatch, KeyMap.cpp:120–126: `RunFunction(lookup->moduleName, lookup->function)`).
	 *
	 * Every row takes that path: the engine-owned rows below are the ports of the same
	 * upstream functions, run with the seam arguments boot owns (the save/load boundary,
	 * the game window). After them the generic dispatch asks the script registry
	 * directly — the pre-r1632 hard-coded list is gone (w9-UI-2). The host hook runs
	 * before the generic dispatch because, until the real-CHU-GUI milestone, the host is
	 * the visible path for the windows it owns (rule 13's interim order). A row nothing
	 * can run is logged and reported unhandled (rule 12) — the key itself is still
	 * consumed, exactly like a resolved keymap key upstream. */
	function runKeymapFunction(moduleName, functionName, button = null) {
		if (`${moduleName}.${functionName}`.toLowerCase() === "guisave.quicksavepressed") {
			// GUISAVE.py:153–161 asks GameCheck.IsTOB (GameCheck.py:64–65): worldm25 exists
			// and the start screen's oldgame var (bg2/Start.py:15–31) is 0. An unset var is
			// None upstream (GUIScript.cpp:4060–4064), so without that choice it is not ToB.
			const isTOB = gameCheckIsTOB({
				hasResource: (ref) => scheduler.hasSync(ref, extToType("wmp")),
				getVar: (name) => dictionary.get(name) ?? null,
			});
			const tokens = {
				gameType,
				SetToken: (name, value) => tokenDictionary.set(name, value),
				getVar: (name) => dictionary.get(name) ?? null,
			};
			quickSavePressed(tokens, isTOB, requestSaveGame);
			return true;
		}
		// CommonWindow.py:8–41 — Hide_Interface / Right_Interface rows.
		if (moduleName === "CommonWindow" && functionName === "ToggleGUIHidden") {
			toggleGUIHidden(game);
			return true;
		}
		if (moduleName === "CommonWindow" && functionName === "PortraitPanePress") {
			portraitPanePress(game);
			return true;
		}
		// MessageWindow.py:81–82 — Left_Interface minimizes the options pane.
		if (moduleName === "MessageWindow" && functionName === "ToggleMenuWindow") {
			MessageWindowGui.toggleMenuWindow();
			return true;
		}
		// The host binds the shared (BG2) pages. A game with its own script of that name runs
		// that one: `import GUIMA` finds `GUIScripts/pst` first (GUIScript.cpp:13243–13254), so
		// PST's map button must not open BG2's GUIMAP. The load boundary stays the host's.
		const ownScript = hasOwnGuiScript(gameType, moduleName);
		if (
			(!ownScript || moduleName === "GUILOAD") &&
			guiHooks.runKeymapFunction?.(moduleName, functionName, button) === true
		)
			return true;
		if (`${moduleName}.${functionName}`.toLowerCase() === "guiload.quickloadpressed") {
			// GUILOAD.py:169–175 — the `Quick_Load` keymap row. The host gets the first
			// chance (above): its load boundary is the platform's — the host restarts its
			// session bound to the slot, because the engine's load path replaces a fresh
			// session (r1314). When no host handled it, boot runs the same GUILOAD law over
			// the engine's own Interface calls: StartLoadScreen reaches the script engine
			// exactly as Game::LoadMap does (Game.cpp:872–875), LoadGame queues
			// Interface::SetupLoadGame (Interface.cpp:2505–2509) and EnterGame sets
			// QF_ENTERGAME for HandleFlags (Interface.cpp:816–894).
			GUILOADGui.quickLoadPressed({
				getSaveGames: () => saveGames.getSaveGames(),
				startLoadScreen: () => runGUIScript("LoadScreen", "StartLoadScreen"),
				loadGame: (save) => queueLoadGame(save),
				enterGame: () => setQuitFlag(getQuitFlag() | QuitFlags.ENTERGAME),
			});
			return true;
		}
		// KeyMap.cpp:125–126 — the registry decides: any row whose module/function has a
		// port runs here, resolved through the same alias layer engine dispatch uses.
		// RunPyFunction prints a Python error and keeps going (GUIScript.cpp:13461+), so a
		// failing handler is logged and the key still counts as consumed instead of
		// unwinding the input loop.
		if (resolveGUIScriptFunction(moduleName, functionName, gameType)) {
			try {
				// A clicked control is its callback's argument (PythonCallbacks.h:139, GUIScript.cpp:3000).
				if (button) runGUIScript(moduleName, functionName, guiScriptSvc(), button);
				else runGUIScript(moduleName, functionName);
			} catch (error) {
				logger.event(
					LOG_LEVEL.ERROR,
					"GUIScript",
					{ moduleName, functionName },
					"RunFunction {}::{} failed: {}",
					moduleName,
					functionName,
					error?.message ?? error,
				);
			}
			return true;
		}
		logger.event(
			LOG_LEVEL.WARNING,
			"KeyMap",
			{ moduleName, functionName },
			"keymap function {} has no port consumer",
			`${moduleName}.${functionName}`,
		);
		return false;
	}
	// KeyMap::ResolveKey (GameControl.cpp:704–728, :810–813): every group-0 row is
	// the keymap's, not only the quick-save shortcut.
	guiHooks.resolveKey = (key, group) => keyMap.resolveKey(key, group);

	const readCampaignWorldMap = (bytes, ref = worldMapRef, bytes2 = null, ref2 = "") =>
		buildWorldMapArray(parseWmp({ name: `${ref}.wmp`, bytes, bytes2, name2: `${ref2}.wmp` }), {
			getString,
			getMapSprite: mapImage,
			getAnimationFactory: cache.peekBamFactory,
			hasFeature: hf,
			loadTable: (ref) => gameData.loadTable(ref, true),
			// WorldMap.cpp:517–538 — UpdateReachableAreas reads `WORLDE.2DA`'s variable through
			// Game::GetGlobal; the default `() => 0` answered every row, so no reveal ever
			// applied (WMT-3, r2103).
			getGlobal: (name, fallback) => game?.getGlobal?.(name, fallback) ?? fallback ?? 0,
		});

	function loadedGameArea(gam) {
		return resolveSavedGameArea(gam, {
			loadTable: (ref, silent) => gameData.loadTable(ref, silent),
			getDictionary: (name, fallback) => dictionary.get(name) ?? fallback,
		});
	}

	/** Load the unmodified campaign from the game resource path (Interface.cpp:2544–2550). */
	async function loadCampaignTemplate(
		ref = "BALDUR",
		mapRef = worldMapRef,
		mapRef2 = "",
		versionOverride = GAMVersion.GemRB,
	) {
		// Interface::LoadGame is all-or-none (`Interface.cpp:2528–2625`: the new Game is built in a
		// `unique_ptr` and published only at `:2612–2613`; `cleanup:` keeps the old one). The port
		// keeps one Game in place, so it reads everything that can fail *first* and resets at the
		// end — a missing GAM, a bad CRE or a missing WMP now costs the load, not the running
		// session (PR57-1, rule 27).
		const bytes = await scheduler.getBytes(ref, extToType("gam"));
		if (!bytes) throw new Error(`Campaign template ${ref}.gam not found`);
		const gam = parseGam({ name: `${ref}.gam`, bytes }, gamOptions);
		// The GAM decoded, so the campaign exists; the actor reads below go through the cache
		// and need the reset first (PR57-1).
		resetForLoad();
		const [party, actors] = await Promise.all([
			loadGamActors(gam.party, "Party", true),
			loadGamActors(gam.npcs, "Campaign", false),
		]);
		await prepareNpcReplacements(actors);
		// Interface.cpp:2512–2516,2578–2594,2612–2614 stages GAM and WMP
		// before publishing the replacement world. The fresh-game bridge already
		// owns its empty Game, so defer applying GAM state until both are ready.
		const wmpBytes = await scheduler.getBytes(mapRef, extToType("wmp"));
		const wmpBytes2 = mapRef2 ? await scheduler.getBytes(mapRef2, extToType("wmp")) : null;
		if (!wmpBytes && !wmpBytes2) throw new Error(`Campaign world map ${mapRef}.wmp not found`);
		const newWorldMap = wmpBytes
			? readCampaignWorldMap(wmpBytes, mapRef, wmpBytes2, mapRef2)
			: readCampaignWorldMap(wmpBytes2, mapRef2);
		game.services.loadProgress?.(20); // Interface.cpp:2598 — the WMP is open, the SAV unpack starts
		const options = { saveAsOriginal: config.SaveAsOriginal, versionOverride };
		const currentArea = party.length ? loadedGameArea(gam) : null;
		requireActiveLoad("campaign");
		// Interface.cpp:2609–2610 — "rarely caused crashes while loading, so stop the
		// ambients" right before the objects are swapped (found-issues M3, r2092).
		getAmbientManager()?.reset?.();
		// GAMImporter.cpp:172–192 — a base GAM may contain an authored party.
		if (party.length) importSavedGame(game, gam, party, actors, currentArea, options);
		else importCampaignTemplate(game, gam, actors, options);
		game.currentCampaign = campaign?.name ?? ""; // CAMPAIGN-1: the template is the game's own
		if (isAnyEE({ gameType })) MessageWindowGui.openLogOfNewGame(game);
		++auxLoad;
		tlkImporter.closeAux();
		logger.message(
			"Boot",
			"campaign {}.gam loaded: {} NPCs imported, {} party slots, {} globals",
			ref,
			actors.filter(Boolean).length,
			gam.party?.length ?? 0,
			gam.globals?.length ?? 0,
		);
		publishWorldMap(newWorldMap);
		game.services.loadProgress?.(70); // Interface.cpp:2617 — the swap is complete
		return gam;
	}

	/** Interface::LoadGame (Interface.cpp:2512–2616), with the host supplying the slot bytes. */
	// Interface lifetime (Interface.cpp's `this`). A boot closure is one Interface; the host
	// closes it on re-boot instead of leaving two live engines in one page (rule 13 seam).
	let interfaceClosed = false;

	async function loadSavedGame(
		{ gam: gamBytes, sav: savBytes, wmp: wmpBytes },
		versionOverride = GAMVersion.GemRB,
	) {
		// Interface::LoadGame is all-or-none: the replacement is built in a `unique_ptr` and
		// published only at `Interface.cpp:2612–2613`, and `cleanup:` (`:2623–2625`) leaves the
		// old game alive. The port keeps one Game in place, so the destructive prologue
		// (`resetForLoad`) waits until every read that can fail has succeeded — otherwise a
		// truncated GAM, a missing WMP or a missing area cost the player the whole party
		// (PR57-1). A second load still replaces the running game (found-issues RELOAD-1…3).
		const gam = parseGam({ name: "saved game.gam", bytes: gamBytes }, gamOptions);
		// No party-slot validation: GAMImporter.cpp:341,460 imports what the data holds and
		// Game::ConsolidateParty (Game.cpp:307–321) repairs the numbering on EnterGame. The
		// port's hard refusal rejected saves GemRB loads (R15-5, r2105) — and an empty `PCs`
		// is not a refusal either: `GAMImporter.cpp:174–189` imports nothing and
		// `ConsolidateParty`'s loop is a no-op at size 0 (`Game.cpp:308`), so a GAM with no PC
		// records loads as the NPC roster it carries (PR57-2).
		// Port addition (debugging aid): what is being restored.
		logger.message(
			"SaveGame",
			"Loading saved game: {} party, {} NPCs, SAV {} bytes",
			gam.party.length,
			gam.npcs.length,
			savBytes?.length ?? 0,
		);
		// Interface.cpp:2535's cache purge runs in resetForLoad, for both load arms (R15-4, r2105).
		const archive = parseSav({ name: "saved game.sav", bytes: savBytes });
		const extractor = archive.createAREExtractor();
		const source = createSavedResourceSource(archive, compression, extractor);
		// Interface.cpp:2552–2569: EE stores the WMP in SAV. Classic uses the loose slot WMP.
		// CAMPAIGN-1: a save names its campaign (Game.h:275), and with that its map.
		const saved = readCampaign(
			gameData.loadTable("campaign", true),
			gam.enhancedHeader?.currentCampaign,
		);
		const mapRef = saved?.worldMap ?? (campaign ? homeCampaign.maps : getWorldMapNames())[0];
		const mapBytes = gamOptions.enhancedEdition
			? (archive.getBytesSync(`${mapRef}.wmp`, compression) ??
				scheduler.getBytesSync(mapRef, extToType("wmp")))
			: wmpBytes;
		if (!mapBytes) throw new Error(`Saved world map ${mapRef}.wmp not found`);
		const newWorldMap = readCampaignWorldMap(mapBytes, mapRef);
		game.services.loadProgress?.(20); // Interface.cpp:2598 — the WMP is open, the SAV unpack starts
		const currentArea = loadedGameArea(gam);
		const areaType = extToType("are");
		const areaBytes =
			source.getResource(currentArea, areaType)?.data ??
			scheduler.getBytesSync(currentArea, areaType);
		if (!areaBytes) throw new Error(`Saved area ${currentArea}.are not found`);
		// No area decode here: `Interface::LoadGame` (:2512–2625) opens GAM, SAV and WMP and
		// decodes the *roster*; the active ARE is first read by `Game::ChangeMap` when the
		// game control enters (:847–854). A bare `parseAreEntities(...)` used to sit here and
		// threw its result away — 0.71 ms of a 210 ms load on AR0602 (LI57-1, rule 21).
		// Every read above is archive-local and cannot be poisoned by the outgoing session;
		// from here on the reads go through the cache/search path, so the prologue must run
		// first — it drops the previous SAV source and clears the saved lookups (PR57-1).
		if (!gam.party.length) {
			// Not a refusal: the roster is the NPC list (PR57-2).
			logger.message("SaveGame", "Saved game carries no PC records; loading its NPC roster");
		}
		enterCampaign(saved?.name ?? "");
		resetForLoad();
		const [party, actors, auxiliary] = await Promise.all([
			loadGamActors(gam.party, "Party", true),
			loadGamActors(gam.npcs, "Campaign", false),
			readSaveAux(archive),
		]);

		requireActiveLoad("save");
		// Interface.cpp:2609–2610 — stop every ambient before the new game is published; the
		// previous game's bed otherwise plays under the loading screen (found-issues M3, r2092).
		getAmbientManager()?.reset?.();
		importSavedGame(game, gam, party, actors, currentArea, {
			saveAsOriginal: config.SaveAsOriginal,
			versionOverride,
		});
		// GemRB extracts the save into CachePath, so files written there later (SwapoutArea,
		// SaveStore) replace the saved ones. The SAV source sits right behind the cache.
		const searchPath = scheduler.rm.searchPath;
		searchPath.splice(searchPath.findIndex((s) => s.getDescription() === "Cache") + 1, 0, source);
		saveSource = source;
		runningSave = archive;
		game.services.saveGameAREExtractor = extractor;
		cache.clearSavedResourceLookups();
		gameData.stores.clear();
		++auxLoad;
		tlkImporter.overrideTlk = auxiliary;
		publishWorldMap(newWorldMap);
		game.services.loadProgress?.(70); // Interface.cpp:2617 — strings->OpenAux() done
		return gam;
	}

	/**
	 * Interface::LoadGame's prologue (:2512–2536) applied to the running engine.
	 * Upstream builds a *new* Game, WorldMap and Calendar and swaps them in at the end
	 * (`game = std::move(newGame)`, :2613); the port keeps one Game object, so the same
	 * all-or-none end state is reached by re-initializing that object before the import. Every
	 * per-game store Interface itself owns is reset here for the same reason, so a second load
	 * starts from exactly the state a fresh boot has. Without it a reload ran on top of the
	 * previous game — stale `<TOKEN>`s, the old calendar, the old SAV's resources first in the
	 * search path — and the importer's fresh-game guard tripped (found-issues RELOAD-1…3).
	 */
	function resetForLoad() {
		// Interface.cpp:2520 — LoadGame's own first write: every cached store is saved back
		// before the game dies, so a shop changed in the outgoing session keeps its inventory
		// instead of losing it to the reset (R15-3, r2105).
		gameData.saveAllStores();
		game.services.loadProgress?.(10); // Interface.cpp:2534
		// :2535 — `if (!config.KeepCache) DelTree(config.CachePath, true)`: the WHOLE cache tree
		// leaves on both load arms. The port deleted one arm's saved extensions only, so a
		// campaign load kept the previous session's `.are`/`.sto` in the first search-path entry
		// (R15-4, r2105).
		if (!config.KeepCache)
			for (const key of [...cacheDirectory.keys()])
				if (key.toLowerCase().startsWith(`${CachePath.toLowerCase()}/`)) cacheDirectory.delete(key);
		game.services.loadProgress?.(15); // Interface.cpp:2536
		tokenDictionary.clear(); // :2522 — tokens.clear()
		// :2613 — game = std::move(newGame), in place (Game#reset; the port keeps the identity)
		game.reset();
		// Game#reset re-arms the master script (Game.cpp:69–72) and re-seeds the difficulty from
		// the dictionary (Actor.cpp:1603–1604) through the two services wired below (R15-1/2).
		// :2522 — calendar = std::make_unique<Calendar>()
		if (script?.runtime) script.runtime.calendar = makeCalendar();
		// :2536 — saveGameAREExtractor = SaveGameAREExtractor(sg); the importer replaces it
		// again with the selected slot's extractor, so this only clears the dead game's.
		game.services.saveGameAREExtractor = new SaveGameAREExtractor();
		dropSaveSource();
	}

	/**
	 * Port addition: the extracted SAV source is one per load and belongs to the game that
	 * loaded it. Upstream extracts into `CachePath` and deletes that tree instead
	 * (`Interface.cpp:2535`); a JS source object leaves with the game, or the next load
	 * would serve the previous save's ARE tables (found-issues RELOAD-3).
	 */
	function dropSaveSource() {
		if (!saveSource) return;
		const path = scheduler.rm.searchPath;
		const index = path.indexOf(saveSource);
		if (index >= 0) path.splice(index, 1);
		saveSource = null;
	}

	/** Interface::calendar over months.2da (Interface.cpp:2524, Calendar.cpp:14–30). */
	function makeCalendar() {
		const months = gameData.loadTable("months", true);
		return new Calendar({
			loadTable: () =>
				months
					? Array.from({ length: months.getRowCount() }, (_, i) => ({
							days: months.queryFieldSigned(i, 0),
							name: months.queryFieldAsStrRef?.(i, 1) ?? 0,
						}))
					: null,
		});
	}

	/** LoadGame publishes only to the Interface that ran it (Interface.cpp:2612–2614).
	 * `core->GetGame()` is a process-wide holder in the port (`Interface.js` `gameHolder`),
	 * so comparing against it made a *second* engine in the same page poison the first
	 * one's in-flight load ("Cannot finish loading a save from a closed game session").
	 * The law is about **this** Interface being open, which is what the boot closure's own
	 * `closed` flag records (SAVELOAD24-F3, r2114). */
	function requireActiveLoad(resource) {
		if (interfaceClosed) {
			const error = new Error(`Cannot finish loading a ${resource} from a closed game session`);
			logger.warning("SaveGame", "{}", error.message);
			throw error;
		}
	}

	/** Read a stream's remaining bytes (upstream LoadGame hands whole streams to plugins). */
	function streamBytes(stream) {
		stream.findLength?.();
		const len = stream.size - stream.Pos;
		return len > 0 ? stream.read(len) : null;
	}

	/**
	 * Interface::HandleFlags (Interface.cpp:817–894) wired to boot's load path:
	 * SetupLoadGame queues a SaveGame holder (Interface.cpp:2505–2509), the loop
	 * pump consumes QF_LOADGAME and unpacks its streams into loadSavedGame.
	 * Quit/window teardown halves are host seams (thin, rule 13).
	 */
	/** HandleGUIBehaviour seams (:1921–1976): vars, dialog handler, GUIScript call. */
	function dialogGuiBehaviourSeams() {
		return {
			vars: {
				get: (key, def) => dialogDictionary.get(key) ?? def,
				set: (key, value) => dialogDictionary.set(key, value),
			},
			dialogHandler: dialogHandler ?? null,
			runGUI: (module, fn) => runGUIScript(module, fn),
			currentContainer: interfaceGetCurrentContainer(),
			useContainer: interfaceGetUseContainer(),
		};
	}

	/** Read and close the slot's streams before handing their bytes to the async loader. */
	function readSlotStreams(save) {
		let gam;
		let sav;
		let wmp;
		try {
			gam = save.getGame?.();
			sav = save.getSave?.();
			if (!gam || !sav)
				throw new Error(`Queued save '${save.getName?.() ?? "?"}' has no GAM/SAV stream`);
			wmp = save.getWmap?.(0);
			return { gam: streamBytes(gam), sav: streamBytes(sav), wmp: wmp ? streamBytes(wmp) : null };
		} finally {
			gam?.close?.();
			sav?.close?.();
			wmp?.close?.();
		}
	}

	/** HandleFlags (Interface.cpp:845–851) consumes a save holder or the default load. */
	async function pumpLoadGame(save, versionOverride) {
		try {
			// Interface.cpp:2544–2550 — a null save loads the configured base GAM and WMPs.
			if (save === null) {
				const [mapRef, mapRef2] = getWorldMapNames();
				return await loadCampaignTemplate(gameNameResRef, mapRef, mapRef2, versionOverride);
			}
			return await loadSavedGame(readSlotStreams(save), versionOverride);
		} catch (err) {
			// Interface.cpp:2625 aborts; the hosted loader rejects so the flag
			// pump suppresses follow-up actions without terminating the host.
			logTo(logger, LOG_LEVEL.FATAL, "Core", `Unable to load game. ${err?.message ?? err}`);
			throw err;
		}
	}

	/** Interface::QuitGame (Interface.cpp:2481–2501) canonical via seams. */
	function pumpQuitGame(exit) {
		// Port addition (ONEENGINE-1): a host that starts every game with a new engine hears that this one is over.
		guiHooks.gameEnded?.(exit);
		return quitGame(exit, {
			setCutSceneMode: (off) =>
				interfaceSetCutSceneMode(off, {
					gameControl: coreGameControl,
					runGUI: (m, f) => runGUIScript(m, f),
					game: gameRef.game, // :2483 full law (CS_HIDEGUI, :1846–1848)
				}), // :2483 full law
			// :2486–2489 — the ingame music is HardEnd'ed *before* the game dies, the ambient
			// gate closes and the music loop stops (also kills sounds, :2491–2495). None of the
			// three seams was supplied before r2091, so a quit left the area track playing over
			// the main menu and its ambients allocated (found-issues M1).
			music: getMusicMgr(),
			ambientManager: getAmbientManager(),
			musicLoop: getMusicLoop(),
			audioDriver: interfaceGetAudioDrv(), // :2491–2495 (canonical AudioDriver store; no-op proxy today)
			// :2496 `game.reset()` — the seam exists in Interface.js:1499 but no caller supplied it,
			// so quitting to the main menu kept the dead session's Game alive: the roster,
			// `protagonistMode` (a No from a game over disables the next session's
			// EveryoneDead check, Game.cpp:1547–1577) and the area graph. Upstream has no Game
			// object at all after this line; the port's in-place analogue is Game#reset
			// (Interface.cpp:2613's `game = std::move(newGame)` uses the same call on a load).
			gameReset: () => {
				gameRef.game?.reset?.();
			},
			worldmapReset: () => setWorldMap(null), // :2497
			timer, // :2502 GSUpdate(true)
		});
	}

	function pumpCloseWindows() {
		guiHooks.windowManager?.closeAllWindows?.(); // :824, :854
	}

	function pumpFlags() {
		return handleFlags({
			game,
			loadGame: pumpLoadGame,
			quitGame: pumpQuitGame,
			closeAllWindows: pumpCloseWindows,
			enterGame: runEnterGame,
			resetTimer,
			guiscript: guiScriptEngine, // :889–893 CHANGESCRIPT → LoadScript + OnLoad
		});
	}

	/** Interface::SetupLoadGame (Interface.cpp:2505–2509) — queue the save for pumpFlags. */
	function queueLoadGame(save, versionOverride = GAMVersion.GemRB) {
		setupLoadGame(save, versionOverride);
	}

	function publishWorldMap(newWorldMap) {
		setWorldMap(newWorldMap);
		const wm0 = newWorldMap.getWorldMap(0);
		logger.message(
			"Boot",
			"worldmap loaded: {} areas, {} links",
			wm0?.getEntryCount?.() ?? 0,
			wm0?.getLinkCount?.() ?? 0,
		);
		// Interface::LoadGame:2583 — UpdateActorConfig so Game-dependent config reruns.
		refreshActorConfig();
	}

	/**
	 * GemRB_SaveConfig (GUIScript.cpp:4295–4299): `UpdateActorConfig()`, then
	 * `core->SaveConfig()`. The one home for the binding — the GUI-script facade and the engine
	 * seam both call it (RV58-2). `sink` is the host's persistence (the filesystem boundary,
	 * rule 14); the refresh is the binding's and runs whichever writer persists.
	 * @param {(() => unknown) | null} [sink] the host's config writer, if it owns persistence
	 * @returns {unknown} the writer's result
	 */
	function guiSaveConfig(sink = null) {
		refreshActorConfig();
		if (typeof sink === "function") return sink();
		return saveConfig({ config, dictionary, gamedata: gameData });
	}

	function refreshActorConfig() {
		game.infravision?.(); // Port addition (INFRAOPT-1): upstream waits for the next selection
		for (const pc of game.pcs ?? []) pc.setCircleSize?.(); // "Colored Markers" (DEADOPT-1)
		updateActorConfig({
			game,
			gameData,
			applySpell: actorServices.applySpell,
			getDictionaryValue: (name, def) =>
				name === "Difficulty Level" ? game.difficulty : (dictionary.get(name) ?? def),
			// `core->GetDictionary().Set` — `Actor.cpp:1598`/`:1608` write "Difficulty Level" into
			// the GUI dictionary itself ("also set it for GUIOPT"), so the slider, `SaveConfig`'s
			// dump and `LUCommon`'s HP-roll gate all see the clamped value. This callback used to
			// move only the port's `Game.difficulty` mirror, so Nightmare left the dictionary at
			// 0 (the slider bound 0 of 6) and Story Mode left it at 3 (the HP roll then ran where
			// upstream guarantees the maximum) — round-53 OPT53-1.
			setDictionaryValue: (name, val) => {
				dictionary.set(name, val);
				if (name === "Difficulty Level") game.difficulty = val;
			},
		});
	}

	// Interface::CreateTooltip (Interface.cpp:1978–1985) needs the TooltipBack art
	// prepared at init (Interface.cpp:1540–1547): one BAM, frames 0/1/2 = center,
	// left curl, right curl; TooltipMargin/TooltipSpeed come from the game ini.
	const tooltipFontRef = gameIni.getKeyAsString("resources", "TooltipFont");
	// Interface::TooltipFontResRef canonical store (Interface.h:319, Interface.cpp:1520)
	setTooltipFontResRef(tooltipFontRef);
	let tooltipBackground = null;
	const tooltipBackRef = gameIni.getKeyAsString("resources", "TooltipBack");
	// Interface.cpp:1537 — `if (!tooltipBG.IsEmpty() && !config.UseAsLibrary)`: a library host builds
	// no tooltip art at all (TT30-5, r2122). Latent (no shipped caller sets the flag), but it is the
	// same rule the Start script and the fog renderer already follow (`boot.js:2901`, `boot.js:3110`).
	if (tooltipBackRef && !config.UseAsLibrary) {
		const anim = cache.peekBamFactory(tooltipBackRef);
		if (anim) {
			const center = anim.getFrame(0, 0);
			if (center) {
				try {
					tooltipBackground = new TooltipBackground(
						center,
						anim.getFrame(0, 1),
						anim.getFrame(0, 2),
					);
					tooltipBackground.setAnimationSpeed(gameIni.getKeyAsInt("resources", "TooltipSpeed", 0));
					tooltipBackground.setMargin(gameIni.getKeyAsInt("resources", "TooltipMargin", 10));
				} catch (err) {
					// rule 12: a half-configured curl pair must be visible, not silent
					logger.warning(
						"GUI",
						"TooltipBack {} has incomplete curl frames: {}",
						tooltipBackRef,
						err.message,
					);
					tooltipBackground = new TooltipBackground(center);
				}
			} else {
				logger.warning("GUI", "TooltipBack {} frame 0 missing", tooltipBackRef);
			}
		} else {
			logger.warning("GUI", "TooltipBack art {} unavailable", tooltipBackRef);
		}
	}
	// Interface::TooltipBG canonical store (Interface.h:321)
	setTooltipBackground(tooltipBackground);

	// Every actor reads this one list, thousands of times a tick (ServiceCache.js). It is complete
	// here; a write after this line throws instead of reaching some actors late.
	Object.freeze(actorServices);

	return {
		scheduler,
		/** The one injected clock (globals.h GetMilliseconds) — hosts must reuse it
		 * for their own EventMgr/WindowManager constructions (one-clock law). */
		getMilliseconds: () => getMilliseconds(),
		/** Debug seam: the item currently on the cursor (GUIScript DraggedItem). */
		draggedItem: () => getDraggedItem(gameData),
		/** Debug seam: live timer count (Interface::SetTimer deque). */
		timerCount: () => timerCount(),
		key,
		cache,
		gameData,
		/** Debug seam (no upstream getter): the one EffectQueue service literal every
		 * actor/projectile queue is built from — Globals::Init's latches
		 * (pstflags/iwd2fx, EffectQueue.cpp:67–68) plus gamedata->GetSpellProt,
		 * core->Time.GetHour and game->GetGlobal (:2385, :2428, :2447). */
		fxServices,
		/** Interface::CreateTooltip (Interface.cpp:1978–1985) canonical in Interface.js:
		 * TOOLTIP/TOOLTIPBG colors, TooltipFont, and it consumes the TooltipBack art. */
		createTooltip: () => createTooltip(displaymsg),
		// Interface::GetFont/GetTextFont/GetButtonFont (Interface.cpp:1670–1687) over the
		// fonts.2da map (LoadFonts, Interface.cpp:1247–1287). CHU/GUIScript font refs
		// resolve through this map, not through the BAM font cache directly.
		getFont,
		getTextFont,
		getOverheadFont: overheadFont,
		getButtonFont,
		getCursorSprite, // GetCursorSprite (Interface.cpp:3609–3612)
		game,
		/** Port seam (rule 13, SAVELOAD24-F3): a boot closure is one `Interface`, and the
		 * host re-boots the whole engine in one page ("Open" runs `boot()` again). Closing
		 * the abandoned Interface lets its own in-flight load refuse *itself* instead of the
		 * process-wide `core->GetGame()` holder deciding for whichever engine is newest.
		 * The next boot's `destroyInterface()` (boot order step 0) already releases the
		 * previous Interface's members and resource cache, so this only marks the closure. */
		close() {
			if (interfaceClosed) return;
			interfaceClosed = true;
			logger.message("SaveGame", "Interface closed; in-flight loads will refuse");
		},
		createPartyMember,
		loadCampaignTemplate,
		loadSavedGame,
		// Interface::SetupLoadGame (:2505–2509) + HandleFlags pump (:817–894): the
		// host queues a SaveGame holder, then drains flags each frame.
		queueLoadGame,
		pumpFlags,
		/** GUICommon.GetWindowPack (GUICommon.py:21–53) for the host: the same pack the scripts ask
		 * their facade for, so the CHU loader and the GUIScripts cannot disagree (WP28-1, r2118). */
		getWindowPack: () => GUICommonGui.windowPack(guiScriptSvc()),
		/** The whole teardown a re-boot performs (`~Interface` + the resource cache), for a host that
		 * closes the game without booting another one — a host that goes back to the picker.
		 * Upstream never needs it (the process ends); before this accessor the only way to release a
		 * boot's graph was to start another boot (CACHE28-6, r2118). Idempotent. */
		dispose() {
			activeResourceCache?.dispose?.();
			activeResourceCache = null;
			destroyInterface();
		},
		/** Drop the armed start script (Interface.cpp:408) — headless harnesses only (tests,
		 * soak probes); see Interface.js clearNextScript. Hosts use armDevStart. */
		clearNextScript: interfaceClearNextScript,
		/** Host dev entry (mechanics/runtime/boot-order.md §3): arm the DevStart chain in place of the
		 * Start script Init armed — upstream's own `SetNextScript`, as GemRB's demo pack does. */
		armDevStart(entry) {
			guiHooks.devEntry = entry;
			interfaceSetNextScript("DevStart");
		},
		/** Whether the armed `Start` (Interface.cpp:408) resolves to a ported module that serves
		 * this game type. Port addition: upstream always ships the game's own Start.py; a pack
		 * whose Start is not ported yet (classic iwd/how) falls back to bg2's, which refuses. The
		 * host uses this to refuse the start flow loudly instead of waiting on a menu that never
		 * opens. */
		hasStartFlow: () => hasStartFlow(guiScriptSvc()),

		guiScriptEngine,
		guiScriptSvc,
		// Interface.h:360 — the player the current movie runs on. The video driver's
		// `core->GetMoviePlayer()` seam (SDLVideo.cpp:136's `PlayingMovie` gate) answers with it, so a
		// running movie suspends compositing exactly as upstream (wave-17 S1-01).
		getMoviePlayer: () => getMoviePlayerRef(),
		isPlayingMovie: () => isPlayingMovie(),
		newSingle,
		updatePregameLoop,
		/** Interface::AskAndExit (Interface.cpp:1993–2012): first press pauses + opens the quit
		 * message, second press exits (movies are skipped, so no movie-stop seam). */
		askAndExit: () =>
			askAndExit({
				game,
				setPause: (on) => setPauseImpl(on),
				runGUI: (m, f) => runGUIScript(m, f),
			}),
		getSaveGames: () => saveGames.getSaveGames(),
		/** CanSave (SaveGameIterator.cpp:453–554), for a host with a save button of its own: 0 or the
		 * reason. It shows the game's own message. */
		canSave: () => saveGames.services.canSave(),
		deleteSaveGame: (save) => saveGames.deleteSaveGame(save),
		// GUIWMAP travel law needs these GemRB bindings on the boot API (r1072).
		getWorldMap: worldMapFor,
		createMovement,
		/** GemRB.GetRumour (GUIScript.cpp:10123–10134): the percent roll, then
		 * Interface::GetRumour (Interface.cpp:3549–3567) — rerandomize and pick a
		 * random eligible dialog state's StrRef (-1 when none). */
		getRumour: (percent, resRef) => {
			// GUIScript.cpp:7833–7841 percent gate — upstream rolls on the engine RNG
			// (RAND(0,99)); default to coreRoll, never Math.random (r1457).
			const rand = script?.runtime?.rand ?? ((min, max) => interfaceRoll(1, max - min + 1, min));
			if (rand(0, 99) >= percent) return -1;
			return rumourOf(resRef);
		},
		/** GemRB.RestParty (GUIScript.cpp:11617–11655) in the sync binding shape
		 * the inn RentConfirm path consumes ({Error, ErrorMsg, Cutscene}). */
		syncRestParty: (flags, dream, hp) => restPartyScript(flags, dream, hp),
		/** CreateSaveGame (SaveGameIterator.cpp:638–709): a new or replaced named slot.
		 * `force` is upstream's own parameter (SaveGameIterator.h:28) and skips the
		 * `CanSave()` gate at `:405–406`; only the Debug drawer's export passes it, so a
		 * diagnostic capture of a combat or dialog state names itself in the log. */
		saveGame: (
			slotname,
			save = null,
			preview = null,
			{ displaySuccess = true, force = false } = {},
		) => saveGames.createSaveGame(save, slotname, preview, force, displaySuccess),
		saveGameSlot,
		/** Port addition (LEFTPANEL-1): the game's own words for a save that is stored. A host that
		 * stores files later writes with `displaySuccess: false` and calls this when they are safe. */
		reportSaved: (quick = false) =>
			displaymsg.displayMsgCentered(
				quick ? HCStrings.QSaveSuccess : HCStrings.SaveSuccess,
				FT.ANY,
				GUIColors.XPCHANGE,
			),
		quickSaveKey,
		/** core->GetKeyMap (Interface.h:492) — the GUIScripts resolve SetHotKey
		 * row names and the host checks authored key bindings through it. */
		keyMap,
		set onSaveRequested(callback) {
			onSaveRequested = callback;
		},
		getMouseScrollSpeed,
		/** Interface::ResetActionBar (Interface.h:730–734) — Window::DispatchEvent
		 * calls it for a right-press on window chrome or a disabled control
		 * (Window.cpp:583–595), so the host's WindowManager services expose it. */
		resetActionBar,
		/** The Interface ctor's hotkey (Interface.cpp:665–671): Ctrl+Space runs
		 * Console.ToggleConsole on KeyDown. Upstream's EventMgr is static; the port's is the
		 * host's instance, so the host calls this when it attaches one (wave-16 W16-S1-06 —
		 * the hotkey was never registered, so Console.js was unreachable). */
		registerInterfaceHotKeys: (events) => {
			if (typeof events?.registerHotKeyCallback !== "function") {
				Log(LogLevel.ERROR, "Interface", "registerInterfaceHotKeys: no EventMgr to register on");
				return false;
			}
			// One registration per EventMgr instance (LI57-5, `registerInterfaceHotKeys` in
			// core/Interface.js): the host attaches its EventMgr on every boot, and a repeat
			// used to append a second Ctrl+Space callback to the same key.
			return interfaceRegisterHotKeys(events, (module, fn) => runGUIScript(module, fn));
		},
		/** GUIOPT variable writes (GUIOPT.py:286–338; GUIScript.cpp:3972–3975,4295–4298). */
		setGameplayOption,
		openSaveAux,
		/** GUIScript.cpp:5543–5552 and Interface::UpdateString (Interface.cpp:1345–1353). */
		createString: (ref, text) => guiCreateString(ref, text),
		/** GemRB.SaveConfig (GUIScript.cpp:4295–4299) — GUIOPTExtra's config windows persist
		 * through it (GUIOPTExtra.py:85,102). `sink` is the host's persistence; without one the
		 * engine's ini dump (Interface::SaveConfig, Interface.cpp:2389–2430) runs. Either way the
		 * binding's own `UpdateActorConfig()` runs first (RV58-2). */
		saveConfig: (sink = null) => guiSaveConfig(sink),
		/** Interface::INIConfig (Interface.h:702) — the GUIScript SV_INICONF value. */
		getINIConfig,
		// PrepareINIKeyList (GUIOPTExtra.py:121–181) — the same module-level law the facade
		// carries, so a script bag sees one implementation (rule 11).
		getIniText: readIniText,
		getConfigText: readConfigText,
		prefetchClassAbilities,
		moveInventoryItem,
		slotLayout,
		/**
		 * Interface::SetPause (Interface.cpp:4049–4072): freeze/unfreeze scripts through
		 * DF_FREEZE_SCRIPTS. Soft pauses are ignored in cutscenes/dialogue unless `forced`
		 * (PF_FORCED). @returns {boolean} whether the state changed
		 */
		setPause: (on, opts) => setPauseImpl(on, opts),
		/** Interface::TogglePause (Interface.cpp:4040–4047): the unforced toggle every player
		 * pause control uses (space, controller START, the clock dial). @returns {0|1} */
		togglePause: () => togglePauseImpl(),
		isPaused: () => Boolean(gameControl.getDialogueFlags() & DF_FREEZE_SCRIPTS),
		/** GameSetFormation(Which): choose one of the 5 preset formations (Game.WhichFormation). */
		setFormation: (which) => {
			if (!Number.isInteger(which) || which < 0 || which > 4) return false;
			// a game without saved presets (all zero) gets the table order 0..4
			if (game.formations.every((f) => f === 0)) game.formations = [0, 1, 2, 3, 4];
			game.whichFormation = which;
			return true;
		},
		/** Preset formation index and the 5 preset names (formatio.2da row names). */
		getFormationInfo: () => {
			const tab = gameData.loadTable("formatio", true);
			if (game.formations.every((f) => f === 0)) game.formations = [0, 1, 2, 3, 4];
			return {
				selected: game.whichFormation,
				names: game.formations.map((f) => tab?.getRowName(f) ?? `Formation ${f}`),
			};
		},
		/** GemRB.GetCombatDetails for the PC's main/off hand (AC, to-hit and damage breakdowns). */
		combatDetails: (pc, hand = 0) => getCombatDetailsReport(pc, hand),
		damageRange,
		/**
		 * Open a transaction session for a store resref (prefetches the STO and its items). Pricing
		 * uses the party's best charisma and the reputation table (GUISTORE.GetRealPrice).
		 */
		openStoreSession: async (ref) => {
			await cache.prefetchStore(ref);
			const rec = cache.peekStore(ref);
			if (!rec) return null;
			await Promise.all(
				rec.saleItems.map((i) => cache.prefetchItem(i.resref.toUpperCase()).catch(() => null)),
			);
			// Interface::SetCurrentStore → gamedata->GetStore: the one cached Store that script
			// actions (AddStoreItem, RemoveStoreItem…) change too, not a fresh copy
			const store =
				gameData.getStore(ref) ??
				storeFromRecord(rec, ref, null, {
					saveAsOriginal: config.SaveAsOriginal,
					// STOImporter.cpp:125–134 — conditional stock (PST `InfiniteSupply > 0`):
					// the strref holds trigger text, DialogMgr::GetCondition compiles it
					// (DLGImporter.getCondition) and the script runtime evaluates it against
					// the shopper (Store.cpp:44–56). w10 GS-9 wired these through.
					getString: (strref, flags) => getString(strref, flags),
					getCondition: (text) => getCondition(text, script.runtime),
					evaluateCondition: (condition, shopper) =>
						script.runtime.evaluateCondition(condition, shopper),
				});
			logTo(logger, LOG_LEVEL.MESSAGE, "Store", `store session ${ref}`, {
				store: ref,
				type: store.Type,
				items: store.items.length,
			});
			const jewel = ["GEM", "RING", "AMULET"].map((n) => itemTypeRules.getRowIndex(n));
			const session = logStoreSession(
				logger,
				ref,
				new StoreSession(store, {
					game,
					services: {
						getStore: (name) => gameData.getStore(name),
						getItem: (r) => gameData.getItem(r.toUpperCase(), true),
						freeItem: (itm, ref, free) => gameData.freeItem(itm, ref, free),
						makeItem: (si, pc) => {
							const item = new CREItem(si);
							pc.inventory.sanitizeItem?.(item);
							return item;
						},
						chrBonus: () =>
							gameData.getCharismaBonus(
								Math.max(...game.pcs.map((p) => p.getStat(IE.IE_CHR))) - 1,
								0,
							),
						// FEAT_MERCANTILE_BACKGROUND is checked on the bartering pc — the
						// pc GetRealPrice receives (the selected PC in Buy/SellPressed),
						// NOT the best-charisma pc the chr bonus uses (GUISTORE.py:1763–1769)
						mercantile: (pc) => {
							const p = pc ?? game.getSelectedPCSingle?.(false) ?? game.pcs?.[0];
							return (p?.getFeat?.(Feat.MercantileBackground) ?? 0) > 0;
						},
						repMod: () => {
							// RepModTable is loaded only when not IWD2 (GUISTORE.py:207–209)
							// GameCheck.IsIWD2 (GameCheck.py:27–28)
							if (guiGameFamilyFlags().isIWD2) return null;
							const rep = gameData.loadTable("repmodst", true);
							if (!rep) return null;
							// raw column `reputation // 10 - 1` (GUISTORE.py:1798–1799); an
							// out-of-range column reads the 2da default (2DAImporter.cpp:102–116)
							return rep.queryFieldSigned(0, Math.trunc(game.reputation / 10) - 1);
						},
						isJewelry: (it) => jewel.includes(it.ItemType),
						roll: interfaceRoll,
						// `GemRB.GetPlayerStat (pc, IE_PICKPOCKET)` (GUISTORE.py:1592) resolves
						// thieving ids through `GetSkill` in RULES_3ED games
						// (GUIScript.cpp:214–215) **and** narrows anything above 0x80000000 to
						// its signed form (:6151–6154), so the seam is the ported GetPlayerStat
						// and not the raw stat (R17-TH-02, r2107; THF34-1, r2126: a skill that
						// wrapped negative stole where upstream is caught).
						pickpocket: (pc) => guiGetPlayerStat(pc, IE.IE_PICKPOCKET, 0, hf),
						// GemRB.StealFailed (GUIScript.cpp:12016–12051): reputation hit, the owner's StealFailed
						// trigger and (bg2) an attack on the thief
						stealFailed: (pc) => {
							// GemRB.StealFailed (GUIScript.cpp:12016–12051)
							const ownerId = script?.runtime.getCurrentStore?.()?.getOwnerID?.();
							const owner = (ownerId && game.getActorByGlobalID?.(ownerId)) ?? null;
							if (!owner) {
								Log(LogLevel.WARNING, "GUIScript", "No owner found!"); // :12028–12030
								return;
							}
							const thief = pc ?? game.findPC?.(game.getSelectedPCSingle?.());
							if (!thief) {
								Log(LogLevel.WARNING, "GUIScript", "No thief found!"); // :12032–12034
								return;
							}
							const repmod = gameData.getReputationMod(2);
							if (repmod) game.setReputation(game.reputation + repmod);
							if (hf(GFFlags.STEAL_IS_ATTACK)) owner.attackedBy?.(thief);
							owner.addTrigger(new TriggerEntry(TRIGGER.stealfailed, thief.getGlobalID()));
						},
						hasFeature: hf,
						applySpell: (r, target, owner, level) =>
							actorServices.applySpell?.(r, target, owner, level),
					},
				}),
			);
			// GUISTORE.py:195 — `Store = GemRB.GetStore()`: the store window reads the store
			// the core holds, so the session becomes GUISTORE's module global instead of riding
			// the host's svc bag (the async prefetch is the documented r1690 deviation;
			// upstream's OpenStoreWindow takes no arguments at all).
			GUISTOREGui.bindStoreSession(session, ref);
			return session;
		},
		/** LeaveStore (GUIScript.cpp), also used by the host for inventory-opened bags. */
		leaveStore: (ref) => {
			if (resRefEquals(script?.runtime.getCurrentStore()?.Name, ref)) {
				script.runtime.closeCurrentStore();
			} else {
				const store = gameData.getStore(ref);
				if (store) gameData.saveStore(store);
				else
					logTo(logger, LOG_LEVEL.WARNING, "Store", `Could not close store ${ref}`, { store: ref });
			}
		},
		/**
		 * Memorize a known spell into a free slot of its level (Spellbook::MemorizeSpell). The copy is
		 * not ready until the party rests (`usable` false), matching the original's prepare-then-rest
		 * flow. @returns {boolean} false when the level has no free slot or the spell is not known
		 */
		memorizeSpell: (pc, type, level, ref, usable = false) => {
			const book = pc.spellbook;
			const known = book?.spells[type]?.[level]?.knownSpells.find(
				(k) => k.SpellResRef.toUpperCase() === ref.toUpperCase(),
			);
			return known ? book.memorizeSpell(known, usable) : false;
		},
		/** GemRB.PrepareSpontaneousCast (GUIScript.cpp:11167–11188) — ActionsWindow's
		 * shift-cast: deplete the memorized copy, rebuild spellinfo for the book type and
		 * report the replacement's index. */
		prepareSpontaneousCast: (pc, ref, type, level, replacement) =>
			guiPrepareSpontaneousCast(null, pc, ref, type, level, replacement),
		/** Remove one memorized copy of `ref` at (type, level); depleted copies go first. */
		unmemorizeSpell: (pc, type, level, ref) => {
			const sm = pc.spellbook?.spells[type]?.[level];
			if (!sm) return false;
			const same = (m) => m.SpellResRef.toUpperCase() === ref.toUpperCase();
			let idx = sm.memorizedSpells.findLastIndex((m) => same(m) && !m.Flags);
			if (idx < 0) idx = sm.memorizedSpells.findLastIndex(same);
			if (idx < 0) return false;
			sm.memorizedSpells.splice(idx, 1);
			pc.spellbook.clearSpellInfo();
			return true;
		},
		/**
		 * The Stop button (GUIClasses "Stop" / ACT_STOP): clear actions and the path of every selected
		 * PC (or `pcs`). Refused while commands are blocked. @returns {number} actors stopped
		 */
		stopParty: (pcs = null) => {
			if (!canIssuePlayerCommand()) return 0;
			const who = pcs ?? game.selected.filter((a) => game.pcs.includes(a));
			for (const a of who) a.stop();
			return who.length;
		},
		/**
		 * The Rest button (GameControl RestParty). Runs Game.CanPartyRest with the given checks (default:
		 * area type, scattered party, mind control, nearby enemies); a refusal returns the reason text
		 * (e.g. "You may not rest here"). On success the party rests 8 hours (heal, recharge, memorize).
		 * @returns {Promise<{ok: boolean, text: string}>}
		 */
		restParty: async ({
			checks = RestChecks.Area | RestChecks.Scattered | RestChecks.InControl | RestChecks.Enemies,
			hp = 0,
		} = {}) => {
			const err = {};
			if (!game.canPartyRest(checks, err)) {
				const reason = err.reason;
				const idx = typeof reason === "string" ? HCStrings[reason] : undefined;
				let text = "You can't rest right now.";
				if (typeof reason === "number") {
					text = (await prefetchString(reason).catch(() => "")) || text;
				} else if (idx !== undefined) {
					text = (await getHCStringAsync(idx).catch(() => "")) || text;
				}
				emitString(text, null);
				return { ok: false, text };
			}
			const before = game.gameTime;
			game.restParty(checks, 0, hp);
			const hours = Math.round((game.gameTime - before) / timeStruct.hour_size);
			// Game.restParty already displays the rested message (#displayRested,
			// Game.cpp:2025–2038); don't emit a second host line. The demo TLK entry
			// lacks the token flag, so <DURATION> stays raw exactly as GemRB shows it.
			const text = `Rested for ${hours} hour${hours === 1 ? "" : "s"}.`;
			return { ok: true, text };
		},
		/** LevelUp.py:462–469 — class abilities follow from the level-stat callbacks. */
		// LUCommon.py:434–436 reads both gates off the GUI dictionary
		// (`Difficulty Level` >= CORE_RULES and not `Maximum HP`); the old options hard-coded
		// `maximumHP: true`, so this path could never roll while the GUIScripts path could
		// (wave-8 #15 / w9-ui residual, fixed r1641).
		prepareLevelUp: prepareLevelUpSeam,
		levelUp: async (pc) => {
			const family = guiGameFamilyFlags();
			const result = levelUpActor(pc, gameData, classTables, {
				getVar: (name) => dictionary.get(name) ?? 0,
				isAnyEE: family.isAnyEE,
				// LevelUp.py:449–489 is the shared 2E flow. PST and IWD2 have
				// their own scripts and spellbook rules.
				...(family.isPST || family.isIWD2
					? { isBG1: family.isBG1, isBG2OrEE: family.isBG2OrEE }
					: levelUpServices(guiScriptSvc())),
			});
			if (result.ok) pc.refreshEffects?.();
			return result;
		},
		/** CanDualClass (GUICommon.py:545): eligibility and the classes the character may switch to. */
		canDualClass: (pc) => canDualClass(pc, gameData, classTables),
		dualClass: dualClassSeam,
		canLevelUp: (pc) => canLevelUp(pc, gameData, classTables, levelUpCheckOpts(pc)),
		/** Records order, with the original class frozen on a dual. */
		classProgress,
		/** Next threshold of the primary or advancing class (0 when capped/unknown). */
		nextLevelXP: (pc) => classProgress(pc)[0]?.next ?? 0,
		getHCStringAsync,
		canUseItemType: (slottype, item, actor, feedback, equipped, say) =>
			interfaceCanUseItemType(slottype, item, actor, feedback, equipped, say),
		clickInfoPoint,
		clickContainer,
		canAccessContainer,
		closeContainer: () => closeCurrentContainer(),
		set onContainerOpen(fn) {
			containerEvents.onOpen = fn;
		},
		set onContainerClose(fn) {
			containerEvents.onClose = fn;
		},
		/** The ported GameControl the host feeds its input events to (draw-move milestone 5). */
		control: coreGameControl,
		getQuickWeapon,
		/** GemRB.SpellCast / GemRB.UseItem (GUIScript.cpp:11366–11441) for the host action bar. */
		spellCast: (actor, type, spell, resRef) =>
			canIssuePlayerCommand() && guiSpellCast(guiScript, actor, type, spell, resRef),
		useItem: (actor, slot, header, forcetarget) =>
			canIssuePlayerCommand() && guiUseItem(guiScript, actor, slot, header, forcetarget),
		guiHooks,
		/** The GemRB.* module services the ported GUIScripts (GUIINV, InventoryCommon) call. */
		guiScript,
		/** GameCheck.IsAnyEE (GameCheck.py:51–52) for the GUIScripts' EE branches — bg2ee,
		 * bgee and pstee, which is the module's answer rather than this file's guess. */
		isEE: guiGameFamilyFlags().isEE,
		/** GemRB.GameType (GameCheck.IsGemRBDemo etc.); "bg2"/"bg2ee" here — the
		 * GUIScripts/demo pack's "demo" type is GemRB's own demo game, not BG2-demo data. */
		gameType,
		/** GemRB.EvaluateString (GUIScript.cpp): GameScript::EvaluateString on the current area. */
		evaluateString: (text) => {
			const area = gameRef.game?.getCurrentArea?.();
			return Boolean(area && script?.runtime.evaluateString(area, text));
		},
		dictionary,
		getTokenDictionary: () => tokenDictionary,
		registry,
		projectileServer,
		scriptRuntime: script?.runtime ?? null,
		textCompiler: script?.textCompiler ?? null,
		// ExportParty (Actions.cpp:6210–6220) → Interface::WriteCharacter
		writeCharacter: writeCharacterExport,
		timer,
		gameControl,
		dialogHandler,
		updateDialogBehaviour,
		updateGameLoop,
		tryToTalk,
		castSpellCommand,
		useItemCommand,
		canIssuePlayerCommand,
		/** Host dialog-panel subscription: ({type:"line"|"options"|"continue"|"end"|…}). */
		/** Host barter-window subscription (EF_OPENSTORE): (storeResRef) => void. */
		set onStoreOpen(fn) {
			storeEvents.onOpen = fn;
		},
		set onStoreClose(fn) {
			storeEvents.onClose = fn;
		},
		set onDialogEvent(fn) {
			dialogEvents.onEvent = fn;
		},
		get onDialogEvent() {
			return dialogEvents.onEvent;
		},
		/** Dialog panel responses (the GUIWORLD.py DialogChoose variable writes). */
		chooseDialogOption: (index) => dialogDictionary.set("DialogChoose", index),
		// GUIWORLD.py:69–72 has exactly one law here — `SetVar("DialogChoose",
		// GetVar("DialogOption"))` — so both seams call the ported `CloseContinueWindow`
		// instead of restating it: three homes for one line is how two of them drift apart
		// (DLG26-3, r2116). A final transition can carry actions (eg. Imoen's JoinParty), so
		// closing the window directly would discard authored state changes.
		continueDialog: () => GUIWORLDGui.CloseContinueWindow({ dictionary: dialogDictionary }),
		closeDialogChoice: () => GUIWORLDGui.CloseContinueWindow({ dictionary: dialogDictionary }),
		/** Host camera sync for the script viewport gate (Scriptable.cpp:221–235).
		 * Update in place so the GlobalTimer's captured viewport reference stays live. */
		setViewportRegion: (r) => {
			gcViewport.origin.x = r.x;
			gcViewport.origin.y = r.y;
			gcViewport.size.w = r.w;
			gcViewport.size.h = r.h;
		},
		set onViewportMove(fn) {
			viewportEvents.onMove = fn;
		},
		time: timeStruct,
		prefetchString,
		getString,
		flushScriptText: () => scriptTextQueue,
		/** Host feedback subscription: (text, actor) => … (combat log / overhead). */
		set onDisplayString(fn) {
			feedback.onString = fn;
		},
		get onDisplayString() {
			return feedback.onString;
		},
		/** Observational script and combat events; never called for idle ticks. */
		set onDebugEvent(fn) {
			diagnostics.onEvent = fn;
		},
		get onDebugEvent() {
			return diagnostics.onEvent;
		},
		platform: { video, audio, input, time, ui },
		// H-2 (r1622): top-level handles the host's UI layer needs — the video driver
		// for captureMouse/startTextInput (gui-window.js, chargen-screen.js) and the
		// audio service — without reaching into platform.*.
		video,
		audio,
		config,
	};
}
