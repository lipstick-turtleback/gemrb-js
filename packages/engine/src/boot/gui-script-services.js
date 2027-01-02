// SPDX-License-Identifier: GPL-2.0-or-later
// Port addition: a part of boot.js, which stands in for the constructor of `Interface` and its globals.
// What the window scripts reach of a running game: the `GemRB` module of Python (GUIScript.cpp), one object for a call.

import { getChannelByName, SFXChannel } from "@gemrb-js/formats/core/Audio/AudioSettings.js";
import { LogLevel } from "@gemrb-js/formats/core/Logging/Logger.js";
import { log as Log, setConsoleWindowLogLevel } from "@gemrb-js/formats/core/Logging/Logging.js";
import { LOG_LEVEL } from "@gemrb-js/formats/core/Logging/MainLogger.js";
import { Point, Size } from "@gemrb-js/formats/core/Region.js";
import { STRING_FLAGS } from "@gemrb-js/formats/core/StringMgr.js";
import { GA } from "@gemrb-js/formats/includes/ie_stats.js";
import { campaignNames, readCampaign } from "../core/Campaign.js";
import { EventMgr } from "../core/GUI/EventMgr.js";
import { DF_FREEZE_SCRIPTS } from "../core/GUI/GameControlDefs.js";
import { getScriptingView, PY_NONE_AS_INT } from "../core/GUI/GUIScriptInterface.js";
import {
	getAmbientManager,
	getAudioPlayback,
	getButtonFont,
	getCurrentWorldMap,
	getINIConfig,
	getMusicLoop,
	getMusicMgr,
	getQuitFlag,
	getWorldMap,
	getWorldMapNames,
	findSlot as interfaceFindSlot,
	roll as interfaceRoll,
	setCutSceneMode as interfaceSetCutSceneMode,
	setNextScript as interfaceSetNextScript,
	PauseFlags,
	QuitFlags,
	setFeature,
	setMasterScript,
	setQuitFlag,
} from "../core/Interface.js";
import { GEMRB_VERSION } from "../core/InterfaceConfig.js";
import { Inventory } from "../core/Inventory.js";
import { keySetting } from "../core/KeyMap.js";
import { canLevelUp } from "../core/LevelUp.js";
import { GAMVersion } from "../core/versions.js";
import * as ConsoleGui from "../GUIScripts/Console.js";
import * as ContainerGui from "../GUIScripts/Container.js";
import { isTOB as gameCheckIsTOB } from "../GUIScripts/GameCheck.js";
import * as GUICommonGui from "../GUIScripts/GUICommon.js";
import * as GUIOPTGui from "../GUIScripts/GUIOPT.js";
import { onDropItemToPC as inventoryCommonOnDropItemToPC } from "../GUIScripts/InventoryCommon.js";
import * as PortraitWindowGui from "../GUIScripts/PortraitWindow.js";
import {
	gameGetFormation,
	gameGetPartyGold,
	getItemDict,
	actorOf as guiActorOf,
	addNewArea as guiAddNewArea,
	countEffects as guiCountEffects,
	createItem as guiCreateItem,
	createPlayer as guiCreatePlayer,
	fillPlayerInfo as guiFillPlayerInfo,
	getGameString as guiGetGameString,
	getPlayerStat as guiGetPlayerStat,
	getSlotItem as guiGetSlotItem,
	getSprite as guiGetSprite,
	getSystemVariable as guiGetSystemVariable,
	setCreatureStat as guiSetCreatureStat,
	setEquippedQuickSlot as guiSetEquippedQuickSlot,
	setupQuickItemSlot as guiSetupQuickItemSlot,
	spellCast as guiSpellCast,
	installPythonBindings,
	updateJournalNote,
} from "../plugins/GUIScript/GUIScript.js";
import {
	dispatchGuiScriptFunction,
	resolveGUIScriptFunction,
} from "../plugins/GUIScript/ScriptModules.js";
import { guiHasResource } from "./resource-cache.js";
import { createLooseTextReader } from "./texts.js";

/** @param {object} boot what `bootEngine` has by then; what comes or changes later is read from it at each use */
export function createGuiScriptServices(boot) {
	const {
		coreGameControl,
		dialogDictionary,
		dictionary,
		game,
		gameData,
		gameType,
		getString,
		guiFamilyFlagsProbe,
		guiGameFamilyFlags,
		guiHooks,
		hf,
		itemTypes,
		actorServices,
		bg2Demo,
		cache,
		classTables,
		config,
		displaymsg,
		dualClassSeam,
		enterCampaign,
		filesystem,
		gameRef,
		guiCreateString,
		guiSaveConfig,
		idsAdapter,
		levelUpCheckOpts,
		palettes16At,
		playDefaultSoundIdx,
		playGameMovie,
		prepareLevelUpSeam,
		queueLoadGame,
		readIniText,
		readWorldMapNow,
		refreshActorConfig,
		resetActionBar,
		runGUIScript,
		setGameplayOption,
		setPauseImpl,
		setTokenSeam,
		togglePauseImpl,
		tokenDictionary,
		updateWorldMapSeam,
		video,
		worldMapFor,
	} = boot;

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
						gs: boot.guiScript,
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
			getPCStats: (which) => boot.guiScript.GetPCStats?.(boot.guiScript, which) ?? null,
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
			...boot.scriptCoreSeams,
			/** core->timer.SetMoveViewPort (GlobalTimer.cpp:43–60) — MapControl::UpdateViewport
			 * (MapControl.cpp:210–221) recentres the game view through it on every area-map
			 * click and drag. The GUI script bag lacked it, so the map logged a refusal and
			 * the view never moved (found by the full chu:live map sweep, CHU-22). */
			setMoveViewPort: (p, speed, center) => boot.timer.setMoveViewPort(p, speed, center),
			/** GemRB.SetGlobal (GUIScript.cpp:4128–4155) reaches the variable store through
			 * GSUtils' SetVariable (`GSUtils.cpp:1787–1829`), which addresses `game->locals`,
			 * an area's or an actor's. The port owns that law on the script runtime
			 * (`ScriptVariables`), so the facade hands the binding the same instance the
			 * script engine uses — without it the binding logged "no variable store" and
			 * every GUI write (the APPEARANCE disguise pair, the PST Specialist) was a no-op. */
			get variables() {
				return boot.script?.runtime?.variables ?? null;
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
				for (const row of changes.keys()) boot.keyMap.assign(row, 0);
				for (const [row, code] of changes) {
					if (code) boot.keyMap.assign(row, code);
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
				dispatchGuiScriptFunction(
					"FloatMenuWindow",
					"openFloatMenuWindow",
					gameType,
					guiScriptSvc(),
					x,
					y,
				),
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
			 * the engine is Interface.js's `Date.now()` timer clock (Interface.js:4480). */
			getLocalHour: () => new Date().getHours(),
			/** GemRB.GetSprite (GUIScript.cpp:3520–3564) — the binding the GUI scripts call
			 * as `GetSprite(resref[, grad, cycle, frame, size])`. A **method**, because
			 * `installPythonBindings` resolves `PY_BINDINGS.GetSprite` through
			 * `callAlias`'s `fn.apply(svc, args)` (GUIScript.js:4629–4641): a `(gs, …)`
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
				const seam = guiHooks.windowServices?.playSound ?? boot.guiScript.playSound;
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
			canSave: () => boot.saveGames.services.canSave(),
			getSaveGames: () => boot.saveGames.getSaveGames(),
			// GUISAVE.py:38,197 — share the host transaction when one is installed.
			gamePreview:
				guiHooks.windowServices?.gamePreview ??
				(() => (video ? guiHooks.windowManager?.getScreenshotPreview(video) : null)),
			saveGame:
				guiHooks.windowServices?.saveGame ??
				((save, name, preview) => boot.saveGames.createSaveGame(save, name, preview)),
			/** GemRB.SaveGame's other prototype, `SaveGame(position[, version, preview])`
			 * (GUIScript.cpp:4319, :4376–4383): `CreateSaveGame(slot,
			 * MultipleQuickSaves, preview)` — the slot form pst/GUISAVE.py:287 uses for
			 * its QuickSavePressed. */
			saveGameSlot: (index, preview = null) =>
				boot.saveGames.createSaveGameAtIndex(
					index,
					preview,
					true,
					Boolean(config.MultipleQuickSaves),
				),
			// GemRB.DeleteSaveGame (GUIScript.cpp:4407–4415 → SaveGameIterator.cpp:709)
			// — GUILOAD.py:189.
			deleteSaveGame:
				guiHooks.windowServices?.deleteSaveGame ?? ((save) => boot.saveGames.deleteSaveGame(save)),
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
				game.currentCampaign !== (boot.campaign?.name ?? "")
					? boot.loadCampaignTemplate(boot.gameNameResRef, ...getWorldMapNames())
					: undefined,
			rumourOf: boot.rumourOf,
			gs: guiHooks.windowServices?.gs ?? boot.guiScript, // GUIScript-module seams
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
				guiCountEffects(boot.guiScript, id, name, param1, param2, resource, source),
			createPlayer: (ref, slot, importChar = 0, version = 0) =>
				guiCreatePlayer(game, gameData, ref, slot, importChar, version),
			createItem: (pc, ref, row, count, charge1, charge2) =>
				guiCreateItem(boot.guiScript, pc, ref, row, count, charge1, charge2),
			// GemRB.SetupQuickItemSlot (GUIScript.cpp:10918–10938) and
			// GemRB.SetEquippedQuickSlot (GUIScript.cpp:10958–11003), for the starting weapon of BG1:EE.
			setupQuickItemSlot: (pc, button, slot) =>
				guiSetupQuickItemSlot(boot.guiScript, pc, button, slot),
			setEquippedQuickSlot: (pc, slot, ability = -1) =>
				guiSetEquippedQuickSlot(boot.guiScript, pc, slot, ability),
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
				const value = boot.script?.runtime?.variables?.checkVariable(sender, name, context) ?? 0;
				Log(LogLevel.DEBUG, "GUIScript", "{} {}={}", context, name, value);
				return value;
			},
			// GemRB.EvaluateString (GUIScript.cpp:7948–7962): the current area is the
			// sender, and the result is a boolean.
			evaluateString: (text) =>
				Boolean(boot.script?.runtime?.evaluateString(game.getCurrentArea?.(), text)),
			// GemRB.SpellCast (GUIScript.cpp:11213–11250) — the console's `cast`.
			spellCast: (actor, type, spell, resRef) =>
				guiSpellCast(boot.guiScript, actor, type, spell, resRef),
			addNewArea: (ref) => guiAddNewArea(boot.guiScript, getCurrentWorldMap(game), ref),
			setMasterScript: (ref, map) =>
				setMasterScript(ref, map, "", {
					game,
					loadWorldMap: readWorldMapNow,
				}),
			enterCampaign, // CAMPAIGN-1
			getCampaign: () => boot.campaign,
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
					boot.tlkImporter.updateString(strRef, content),
				),
			saveCharacter: (pc, name) => boot.writeCharacterExport(name, pc),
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
				if (!boot.script?.runtime?.executeString) {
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
				boot.script.runtime.executeString(sender, text);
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
			aimDialogCamera: () => boot.dialogHandler?.aimCamera(),
			// GetIniText — the `core->config`/filesystem stand GUIOPTExtra.py:124–127 reads
			// (port addition, see readIniText above).
			getIniText: readIniText,
			getConfigText: boot.readConfigText,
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
			getFont: (ref) => boot.guiScript.getFont(ref),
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
				return boot.guiScript.keyMap;
			},
			runKeymapFunction: (moduleName, functionName, button) =>
				boot.guiScript.runKeymapFunction(moduleName, functionName, button),
			getLocalizedSoundDirectory: (type) => boot.guiScript.getLocalizedSoundDirectory(type),
			closeCurrentContainer: () => boot.guiScript.closeCurrentContainer(),
			// TextArea_ListResources (GUIScript.cpp:4644–4719, `core->GetResourceDirectory`).
			getResourceDirectory: (type, profile = false) =>
				boot.guiScript.getResourceDirectory(type, profile),
		});
		return installPythonBindings(svc);
	}
	return { guiScriptSvc };
}
