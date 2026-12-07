// SPDX-License-Identifier: GPL-2.0-or-later
// Host game-UI renderer: decode a CHU window (background MOS and controls)
// into a canvas using the ported CHUImporter/Font/BAM/MOS pipeline. This is
// the view projection of the engine's GUI model (rule 5); the engine owns the controls.

import {
	AudioPreset,
	aiPress,
	BitOp,
	ButtonFlags,
	ButtonState,
	bindActionsWindow,
	bindContainer,
	bindLoadWindow,
	bindMenuWindow,
	bindMessageWindow,
	bindOptionsWindow,
	bindPortraitWindow,
	bindRecordsWindow,
	bindSaveWindow,
	CHUImporter,
	CONTAINER_WINDOW_ID,
	ControlAction,
	closeContainerWindow,
	closeInventoryWindow,
	closeTopWindow,
	EventMgr,
	EventType,
	GEM_KEY,
	GEM_MB,
	GEM_OK,
	gameplayOptionDefaults,
	getAudioPlayback,
	getDraggedItem,
	getScriptingView,
	hasHOW,
	initInventoryWindow,
	isBG1,
	isBG2,
	isBG2OrEE,
	isGemRBDemo,
	isIWD1,
	isIWD2,
	isPST,
	isTOB,
	LOG_LEVEL,
	loadCommonTables,
	ModalShadow,
	mainLogger,
	onDropItemToPC,
	openInventoryWindow,
	openLoadWindow,
	openSaveWindow,
	openStoreWindow,
	Point,
	quickLoadPressed,
	Region,
	restPress,
	SClassID,
	ScrollView,
	SearchmapPoint,
	SFXChannel,
	STRING_FLAGS,
	StartLoadScreen,
	selectionChanged,
	setInventoryRefreshHandler,
	TextContainer,
	toggleInventoryWindow,
	toggleJournalWindow,
	toggleMapWindow,
	toggleOptionsWindow,
	togglePriestWindow,
	toggleRecordsWindow,
	toggleSpellWindow,
	updateInventoryWindow,
	updateRecordsWindow,
	ViewFlags,
	viewAddAlias,
	WindowAction,
	WindowFlags,
	WindowManager,
	WindowPosition,
} from "@grb/engine";
import { createCanvasVideo } from "@grb/platform-web/canvas-video";
import { keyEventFromDom, modifiersFromDom } from "@grb/platform-web/input";

export function createSaveWindowServices(eng, saves, runSave) {
	const unavailable = (operation, name) => {
		mainLogger.warning("GUI", `Save window ${operation} unavailable for '{}'`, name);
		return false;
	};
	return {
		saveGame(slot, name, preview) {
			if (!saves) return unavailable("save", name);
			return runSave(
				() => eng.saveGame(name, slot ?? null, preview, { displaySuccess: false }),
				"Save stored in browser storage",
				"The game could not be saved",
			);
		},
		deleteSaveGame(slot) {
			if (!saves) return unavailable("delete", slot?.getName?.() ?? slot);
			return runSave(
				() => (eng.deleteSaveGame(slot) ? 0 : -1),
				"Save deleted from browser storage",
				"The game could not delete the save",
			);
		},
	};
}

/** Interface.cpp:3780–3818 writes the character and biography in one operation. */
export function createCharacterExportServices(saves) {
	return {
		runCharacterExport(write, name) {
			if (!saves) {
				mainLogger.warning("SaveGame", "Character export unavailable for '{}'", name);
				return -1;
			}
			let result = -1;
			// commitNow synchronously captures every write before publishing the draft.
			void saves
				.commitNow(() => {
					result = write();
					return result;
				})
				.then((code) => {
					if (code === GEM_OK) mainLogger.message("SaveGame", "Exported '{}'", name);
					else mainLogger.warning("SaveGame", "Could not export '{}': {}", name, code);
				})
				.catch((error) =>
					mainLogger.error("SaveGame", "Could not export '{}': {}", name, error.message),
				);
			return result;
		},
		writeCharacterFile(path, bytes) {
			let dir = "";
			for (const part of path.split("/").slice(0, -1)) {
				if (!part) continue;
				dir = dir ? `${dir}/${part}` : part;
				if (!saves.makeDirectorySync(dir)) return false;
			}
			return saves.writeFileSync(path, bytes);
		},
	};
}

/** ScrollView.cpp:65–84 clips children of ContentView to each scroll viewport. */
function clipToContent(view, frame) {
	let visible = frame;
	let child = view;
	for (let parent = child.superView; parent; parent = parent.superView) {
		if (!parent.isVisible()) return new Region();
		if (parent instanceof ScrollView && child === parent.contentView) {
			const viewport = parent.contentRegion();
			visible = visible.intersect(
				new Region(parent.convertPointToWindow(viewport.origin), viewport.size),
			);
		}
		child = parent;
	}
	return visible;
}

/** Interface::EnterGame creates GameControl before Game::LoadMap opens the load
 * screen (Interface.cpp:853–884). Prepare the one HUD WindowManager/CHUImporter
 * early enough for LoadScreen, then let openHudCanvas bind its authored panes on
 * that same stack instead of constructing a second manager. */
export function prepareHudWindowManager(eng, services = {}) {
	const hasFeature = eng.gameData.services.hasFeature;
	const manager = new WindowManager({
		getMouseScrollSpeed: () => eng.getMouseScrollSpeed(),
		getDraggedItem: () => getDraggedItem(eng.gameData),
		// Window.cpp:580–592 hands the right-press that hit no live control to
		// Interface::ResetActionBar (Interface.h:723–727); boot owns the dictionary
		// and the event flag, so the reset arrives through the boot result.
		resetActionBar: () => eng.resetActionBar(),
		// DI seams for the ported Button/ScrollBar draw chain (GetMilliseconds /
		// HasFeature — Button.cpp:100, 113): the engine has no global core.
		// one clock: reuse the engine's injected GetMilliseconds (I6)
		getMilliseconds: () => eng.getMilliseconds?.() ?? Date.now(),
		hasFeature,
		getCursorSprite: eng.getCursorSprite, // Interface.cpp:3611–3614
		// WindowManager.cpp:483–490 reads core->GetGameControl() for the PST overhead
		// hint lift — the DI seam for that core global (rule 14).
		getGameControl: () => services.gameControl ?? null,
		// WindowManager.cpp:796–799 loads the STON* frame edges through
		// gamedata->GetResourceHolder<ImageMgr>(ref)->GetSprite2D() — the seam for it.
		getImageMgr: (ref) => eng.cache.peekImageMgr?.(ref) ?? null,
		getScreenSize: services.getScreenSize,
		// The host already pushes its world raster below the GUI buffers. Keep the
		// real gameWin in the input/cursor chain without drawing an empty buffer over it.
		gameWindowDrawnExternally: true,
		// WindowManager.cpp:37 tooltip(core->CreateTooltip()) — Interface builds it
		// from the TooltipFont/TooltipBack config and the GUIColors (r1020).
		createTooltip: () => eng.createTooltip?.() ?? null,
		// WindowManager::HotKey (WindowManager.cpp:318,323) — the video driver owns
		// the fullscreen and input-grab toggles (Video.js:270,308).
		toggleFullscreenMode: () => eng.video?.toggleFullscreenMode?.() ?? false,
		toggleGrabInput: () => eng.video?.toggleGrabInput?.() ?? false,
		// EventMgr.cpp:247–249/263–265 (CaptureMouse on press/release) and
		// TextContainer.cpp:818/824/848/924 (Start/StopTextInput) — the video driver owns them
		captureMouse: (on) => eng.video?.captureMouse?.(on),
		startTextInput: () => eng.video?.startTextInput?.(),
		stopTextInput: () => eng.video?.stopTextInput?.(),
	});
	const events = new EventMgr({
		windowManager: manager,
		// one clock: reuse the engine's injected GetMilliseconds (I6)
		getMilliseconds: () => eng.getMilliseconds?.() ?? Date.now(),
		captureMouse: (on) => eng.video?.captureMouse?.(on),
		stopTextInput: () => eng.video?.stopTextInput?.(),
	});
	// WindowManager::eventMgr (WindowManager.h:76) — Button::SetHotKey(..., global)
	// and the manager's own hotkey dispatch reach the EventMgr the host feeds.
	manager.setEventMgr(events);
	// Interface.cpp:665–671 — the engine's Ctrl+Space console hotkey rides the same EventMgr.
	eng.registerInterfaceHotKeys?.(events);
	// Canonical WindowManager instance (Interface.h wm member; core->GetWindowManager()).
	// GlobalTimer::DoFadeStep mutates WindowManager::FadeColor; the host's HUD
	// manager is the one DrawWindows reads, not the temporary boot-time seam.
	if (eng.timer) eng.timer.services.windowManager = manager;
	// Interface.cpp:564,878–882 — alias the game window and attach the View-derived
	// GameControl before the CHU panes load. World events and cursors then use the
	// same WindowManager chain as every other view.
	viewAddAlias(manager.gameWin, "GAMEWIN", 0, true);
	const gameControl = services.gameControl;
	const activateGameWindow = () => {
		if (!gameControl) return;
		if (gameControl.getWindow() !== manager.gameWin)
			manager.gameWin.addSubviewInFrontOfView(gameControl);
		manager.gameWin.setDisabled(false);
		manager.gameWin.setVisible(true);
		// Interface.cpp:882 — gamewin->Focus(): without it GetFocusWindow
		// (WindowManager.cpp:341) finds nothing and OnKeyPress never runs, so the
		// keymap hotkeys (Journal/Map/Records...) die.
		manager.gameWin.focus();
	};
	if (gameControl) {
		if (!services.deferGameWindow) activateGameWindow();
		// GameControl.cpp:116–118 — global mouse motion and TAB/ESCAPE taps observe
		// every event after WindowManager and cannot consume it (EventMgr.cpp:317–330).
		events.registerEventMonitor((e) => gameControl.onGlobalMouseMove(e), 1 << EventType.MouseMove);
		// Also observe KeyUp so the held Reveal Details state clears under a top window.
		events.registerEventMonitor(
			(e) => gameControl.dispatchEvent(e),
			(1 << EventType.KeyDown) | (1 << EventType.KeyUp),
		);
	}
	// Interface::GetFont seam + BAM-cache fallback, same as the DOM path.
	const getFont = (ref) => eng.getFont?.(ref) ?? eng.cache.peekBamFont?.(ref) ?? null;
	// ONE service set for both CHU window builders: the host's direct panes below
	// and the CHUImporter the GUIScript LoadWindow seam uses (r1053).
	const windowCreateServices = {
		windowManager: manager,
		getString: (r) => eng.getString(r),
		getFont,
		// Button ctor's SetFont(core->GetButtonFont()) (Button.cpp:24).
		getButtonFont: () => eng.getButtonFont?.() ?? null,
		getBackgroundSprite: eng.cache.peekMosSprite,
		getAnimationFactory: eng.cache.peekBamFactory,
		scrollbarTemplate: eng.cache.peekScrollbarTemplate?.(),
		hasFeature,
		// GUIFactory::LoadWindowPack (GUIFactory.cpp:14–22) needs the pack's bytes:
		// the synchronous GameData read mirrors ResourceManager::GetResourceStream
		// (ResourceManager.cpp:166), the same lazy read the GUIScript LoadWindow
		// binding goes through upstream (no prefetch, rule 11).
		getBytes: (ref, type) => eng.scheduler.getBytesSync?.(ref, type) ?? null,
	};
	// WindowManager::SetGUIFactory (WindowManager.h) hands the window stack its CHU
	// reader, so GUIScript LoadWindow (GUIScript.cpp:503–533 → WindowManager.cpp:87–100)
	// opens authored pack windows on this same manager and the game's draw loop paints
	// them (rule 11: one window stack).
	const factory = manager.setGUIFactory(new CHUImporter(windowCreateServices));
	// Game::LoadMap runs LoadScreen through Interface::RunFunction (Game.cpp:869–872).
	// Publish its LoadWindow boundary before the first map load; openHudCanvas replaces
	// this minimal bag with the full HUD facade without replacing the manager.
	eng.guiHooks.windowManager = manager;
	eng.guiHooks.windowServices = {
		gs: eng.guiScript,
		getFont,
		getAnimationFactory: eng.cache.peekBamFactory,
		getBackgroundSprite: eng.cache.peekMosSprite,
		loadWindow: (id, pack, pos) => manager.loadWindow(id, pack, pos),
	};
	return { manager, events, getFont, factory, activateGameWindow };
}

/**
 * The window half of MessageWindow.OnLoad (MessageWindow.py:22–63), which bg2
 * Game.EnterGame runs (Game.py:20–24) before Interface::HandleFlags enters the
 * protagonist's area (Interface.cpp:868–874). Loading the panes and binding the
 * MsgSys log first lets Game::LoadMap's EndLoadScreen append the loading hint
 * (LoadScreen.py:61–64). Returns null, logged, when the pack lacks the HUD.
 */
export async function loadHudWindows(eng, chuName, prepared, bottomServices = null) {
	const { manager, factory } = prepared;
	if (prepared.windows?.chu.name.toUpperCase() === chuName.toUpperCase()) return prepared.windows;
	if (!factory.loadWindowPack(chuName)) {
		mainLogger.event(LOG_LEVEL.WARNING, "GUI", { chuName }, "CHU resource unavailable");
		return null;
	}
	const chu = factory.chu;
	const winIndexFor = (id) => chu.windows.findIndex((window) => window.windowId === id);
	const menuIndex = winIndexFor(0);
	const partyIndex = winIndexFor(1);
	if (menuIndex < 0 || partyIndex < 0) {
		mainLogger.event(
			LOG_LEVEL.WARNING,
			"GUI",
			{ chuName },
			"authored HUD windows 0/1 missing from CHU",
		);
		return null;
	}

	// CHUImporter.cpp:299–308 resolves label strrefs synchronously while constructing controls.
	// MessageWindow.py:26–61 loads message, actions, menu and portraits in order.
	const flags = WindowFlags.Borderless | ViewFlags.IgnoreEvents;
	const bottom = WindowPosition.Bottom | WindowPosition.Hmid;
	const load = (id, pos) => {
		const win = manager.loadWindow(id, chuName, pos);
		win?.setFlags(flags, BitOp.OR);
		return win;
	};
	const msgWin = winIndexFor(12) >= 0 ? load(12, bottom) : null;
	const actWin = msgWin && winIndexFor(3) >= 0 ? load(3, bottom) : null;
	if (msgWin && actWin)
		msgWin.setFrameOrigin(new Point(msgWin.frame.x, msgWin.frame.y - actWin.frame.h));
	const menuWin = load(0, WindowPosition.Left | WindowPosition.Vmid);
	const partyWin = load(1, WindowPosition.Right | WindowPosition.Vmid);
	if (!menuWin || !partyWin) return null;
	// View aliases (MSGWIN/MsgSys/ACTWIN/OPTWIN/PORTWIN + HIDE_CUT/NOT_DLG) are
	// registered by the ported engine scripts themselves — MessageWindow.js:121–266
	// (MessageWindow.py:28–63) and PortraitWindow.js:312 (PortraitWindow.py:262).
	// The host adds none (rule 13: engine owns the mechanism).
	const facade = eng.guiScriptSvc();
	const messageBinding =
		msgWin &&
		bindMessageWindow(
			msgWin,
			{
				game: eng.game,
				// MWinBG's two GemRB calls (MessageWindow.py:108,118) and SetBackground's
				// SpriteFromPy (:174) come from the engine's own facade, not from host fakes.
				hasResource: facade.hasResource,
				getImage: facade.getImage,
				getSprite: (...args) => facade.getSprite(...args),
				isAnyEE: eng.isEE,
			},
			// The panes MessageWindow.py:44–63 creates itself; the host mounts them and
			// hands them in instead (the interim-UI deviation, decisions.md r2082).
			{
				options: menuWin,
				portrait: partyWin,
				actions: actWin,
				onPaneChange: () => bottomServices?.onPaneChange?.(),
			},
		);
	prepared.windows = { chu, menuWin, partyWin, msgWin, actWin, messageBinding };
	return prepared.windows;
}

/**
 * openHudCanvas (r1019) — the engine-drawn HUD: OptionsWin (window 0) and
 * PortraitWin (window 1) live on ONE WindowManager + EventMgr and are drawn
 * straight onto the game canvas by WindowManager::DrawWindows (r1017) with the
 * ported Button/ScrollBar/Label DrawSelf chains (r1018). Placement is the
 * upstream LoadWindow anchor law: Window::SetPosition (Window.cpp:262–280) —
 * WINDOW_LEFT|WINDOW_VCENTER for OptionsWin (MessageWindow.py:52/54) and
 * WINDOW_RIGHT|WINDOW_VCENTER for PortraitWin (PortraitWindow.py:255); GemRB
 * never scales GUI, so the panes keep their authored CHU size.
 *
 * WindowManager composes the ported window buffers onto the game canvas
 * (r1022). Portraits are engine-drawn: Button::DrawSelf blits the picture and
 * SetupDamageInfo overlays it (PortraitWindow.py:25–81, Button.cpp:159–175).
 */
export async function openHudCanvas(eng, chuName, services = {}, prepared = null) {
	const ready = prepared ?? prepareHudWindowManager(eng, services);
	const { manager, events, getFont } = ready;
	// Game.EnterGame → MessageWindow.OnLoad (bg2 Game.py:20–24) normally loaded the
	// panes before the first map load; load them here only when the host did not.
	const windows = ready.windows ?? (await loadHudWindows(eng, chuName, ready, services.bottom));
	if (!windows) return null;
	const { chu, menuWin, partyWin, msgWin, actWin, messageBinding } = windows;
	const winIndexFor = (id) => chu.windows.findIndex((window) => window.windowId === id);
	const bottomServices = services.bottom ?? null;
	// DialogHandler.cpp:112,166 disables NOT_DLG windows outside a dialogue; the
	// host also blocks the bar while a top window owns the game.
	const syncActionInput = () =>
		Boolean(actWin) &&
		actWin.setFlags(
			ViewFlags.Disabled,
			(bottomServices?.canUseActions?.() ?? true) ? BitOp.NAND : BitOp.OR,
		);
	// GUIWORLD.py's continue/end button (GUIW 9) is opened by the engine pump
	// (boot updateDialogBehaviour → GUIWORLD.dialogStarted/openDialogButton); the
	// host no longer creates it (rule 13: the engine owns the window stack).
	syncActionInput();

	const hud = services.hud;
	// Interface::GetView (known windows the GUIScripts query). The host's DOM top
	// windows only need a truthy stand-in: the ported laws test truthiness
	// (PortraitWindow.py:389–392).
	const HOST_VIEW = Object.freeze({});
	const hudView = (name) => {
		switch (name) {
			case "GAMEWIN":
				return manager.gameWin;
			case "GC":
				return eng.control ?? services.gameControl ?? null;
			case "OPTWIN":
				return menuWin;
			case "PORTWIN":
				return partyWin;
			case "ACTWIN":
				return actWin;
			case "MSGWIN":
				return msgWin;
			default:
				break;
		}
		const active = hud?.getActive?.(); // GUICommonWindows guiActiveKey analogue
		if (name === "WIN_INV") return active === "inventory" || active === "store" ? HOST_VIEW : null;
		if (name === "WIN_STORE") return active === "store" ? HOST_VIEW : null;
		if (name === "WIN_RECORD") return active === "record" ? HOST_VIEW : null;
		// WINHEAL and the other authored windows have no host stand-in yet; the laws
		// treat that as closed (documented deviation, r1037).
		return null;
	};
	// GemRB.GamePause is the engine binding (GUIScript.cpp:10138–10160); the host's
	// former re-implementation is retired (rule 13).
	const gamePause = (pause, quiet = 0) => eng.guiScriptSvc().gamePause(pause, quiet);
	const getTopWindow = () => getScriptingView("WIN_TOP", 0) ?? null;
	const getSaveWindow = () => getScriptingView("GUISAVE", 0) ?? null;
	const getLoadWindow = () => getScriptingView("GUILOAD", 0) ?? null;
	// Which authored page currently holds WIN_TOP (the host's rail needs it for pick/give).
	// The engine owns which window holds WIN_TOP, so the page name is a projection of the
	// scripting group the window was aliased under; `topPage` only records the names the
	// host's own actions used.
	const pageByGroup = {
		GUIINV: "inventory",
		GUIREC: "records",
		GUIMA: "map",
		GUIMG: "wizard",
		GUIPR: "priest",
		GUIJRNL: "journal",
		GUIOPT: "options",
		GUISTORE: "store",
	};
	let topPage = null;
	const trackTop = (page, result) => {
		topPage = result ? page : null;
		return result;
	};
	// The browser's load callback replaces the session at navigation. The
	// GUILOAD confirmation must reach it while the old game loop is suspended.
	const openLoadList = (options) =>
		getLoadWindow() ?? openLoadWindow({ ...windowServices, loadReplacesSession: true }, options);
	const hasTopWindow = () =>
		Boolean(getTopWindow() || getSaveWindow() || getLoadWindow() || manager.modalWindow());
	const getSingleSelection = () =>
		hasTopWindow() ? eng.game.getSelectedPCSingle() : (hud?.getSingleSelection?.() ?? null);
	/** GetSystemVariable is the engine binding (GUIScript.cpp:9657–9697, owned by
	 * boot's GUI-script service since r1491); the host's former re-implementation
	 * is retired (rule 13). */
	const getSystemVariable = (id) => eng.guiScriptSvc().getSystemVariable(id);
	// GameCheck.py:13–63 probes. The ported scripts read them two ways — the
	// GameCheck functions over svc.gameType (Container.js) and plain fields
	// (svc.isIWD2 in Clock.js) — so both are derived from the same GameCheck law
	// here and can never disagree.
	const gameProbe = { gameType: eng.gameType };
	/** The ported GUIScripts' GemRB-module seam (see GUIScripts/Container.js's
	 * header): upstream the scripts call the C++ facade directly; the host injects
	 * the same functions, and loadWindow goes through the CHUImporter above so a
	 * script-opened window lands on THIS manager (WindowManager.cpp:87–100). */
	// Port addition (FA-46): the interim CHU pages are told when a drop changed them. The engine
	// scripts carry no `svc.refresh` facade member — upstream has none — so the repaint is a
	// module-level host seam (the same shape as setSelectionChangeHandler).
	setInventoryRefreshHandler(() => {
		const win = getScriptingView("WIN_INV", 0);
		if (win) updateInventoryWindow(win, windowServices);
	});
	const hostWindowServices = {
		...createSaveWindowServices(eng, services.saves, services.saveOperation),
		gamePreview: () => manager.getScreenshotPreview(eng.video),
		// No `returnToStart` here: the campaign exit is engine law (GUICommonWindows'
		// returnToStart runs GemRB.QuitGame + SetNextScript("Start"), GUIOPT.py:475–476).
		// The browser host used to fill an invented member with a page reload, which kept
		// the upstream pair from ever running (FA-47).
		gs: eng.guiScript,
		game: eng.game,
		// GameCheck reads GemRB.GameType directly.
		gameType: eng.gameType,
		isEE: eng.isEE,
		isBG1: isBG1(gameProbe),
		isBG2: isBG2(gameProbe),
		isBG2OrEE: isBG2OrEE(gameProbe),
		isGemRBDemo: isGemRBDemo(gameProbe),
		isIWD1: isIWD1(gameProbe),
		isIWD2: isIWD2(gameProbe),
		isPST: isPST(gameProbe),
		// GUICommon.GetWindowPack (GUICommon.py:21–71), resolved once at HUD boot.
		getWindowPack: () => chuName,
		loadWindow: (id, pack, pos) => manager.loadWindow(id, pack ?? chuName, pos),
		getPartySize: () => eng.game.getPartySize(),
		maxPartySize: eng.dictionary.get("MaxPartySize") ?? 6,
		getView: hudView,
		getFont,
		getScrollbarTemplate: eng.cache.peekScrollbarTemplate,
		getString: (ref) => eng.getString(ref),
		createString: eng.createString, // GUIScript.cpp:5525–5534 (biography overrides)
		// core->GetTokenDictionary (Interface.h) — <CLASS>/<LEVEL>/<NEXTLEVEL> tokens
		// for the record-sheet overview (GUIREC.GetStatOverview).
		getTokenDictionary: () => eng.getTokenDictionary?.() ?? new Map(),
		getSystemVariable,
		// Container.py:128 ContainerWindow.SetEventProxy(GUICommon.GameControl) —
		// GUICommon.py:770's GC view IS the core GameControl, which here is the same
		// View-derived instance the host feeds the EventMgr taps.
		gameControl: eng.control ?? services.gameControl ?? null,
		gamePause,
		gameData: eng.gameData,
		// GemRB.Button.SetSprites (GUIScript.cpp:2386–2414) loads the BAM through
		// gamedata->GetFactoryResourceAs<AnimationFactory>; the cache seam mirrors it.
		getAnimationFactory: eng.cache.peekBamFactory,
		// GemRB.GetSpell / PlaySound (GUIScript.cpp:8349–8377) — the temple cure pane
		// reads the spell (for its target type) and plays the purchase sound. ApplySpell
		// itself is the engine binding under its upstream name: the pane calls
		// `ApplySpell(pc, resref, ownerID)` and the binding resolves both actors
		// (GUIScript.cpp:11282–11320). The host's own applySpell/getActorById members are
		// gone — they re-implemented that binding's GET_ACTOR_GLOBAL half (r2089/FA-51).
		getSpell: (ref) => eng.gameData?.getSpell?.(ref, true) ?? null,
		// GemRB.GetRumour (GUIScript.cpp:7815–7831) behind Interface::GetRumour
		// (Interface.cpp:3551–3569) — tavern/donate rumour generation.
		getRumour: (percent, ref) => eng.getRumour?.(percent, ref) ?? -1,
		// GemRB.RestParty (GUIScript.cpp:11597–11635) — the inn RentConfirm path.
		restParty: (flags, dream, hp) => eng.syncRestParty?.(flags, dream, hp) ?? null,
		// GemRB.RevealArea (GUIScript.cpp:10042–10054) — ExploreMapChunk on the
		// current area's searchmap; the farsight reveal behind GUIMA.py:RevealMap.
		RevealArea: (x, y, radius, flags) => {
			const map = eng.game.getCurrentArea();
			if (!map) {
				mainLogger.warning("GUI", "RevealArea: no current area to explore");
				return false;
			}
			map.exploreMapChunk(new SearchmapPoint(new Point(x, y)), radius, Boolean(flags));
			return true;
		},
		// GemRB.SetMapnote (GUIScript.cpp:9845–9862) — add or clear a map note.
		SetMapnote: (x, y, color, text) => {
			const map = eng.game.getCurrentArea();
			if (!map) {
				mainLogger.warning("GUI", "SetMapnote: no current area for the note");
				return false;
			}
			if (text) map.addMapNote(new Point(x, y), color, text, false);
			else map.removeMapNote(new Point(x, y));
			return true;
		},
		// GUIOPT.py:32–75's Load/Save/Quit buttons now run the ported engine mechanics
		// (GUILOAD via SetNextScript, GUISAVE's own open, QuitGame + Start) — the host
		// no longer substitutes its own dialogs (rule 13; r1659 W10-GUISB-4).
		// GUIOPTExtra.py:71,88 — Interface::SaveConfig. The host's own writer (browser
		// storage of the gameplay options) wins; the engine's ini writer is the fallback.
		saveConfig: () => services.saveConfig?.() ?? eng.saveConfig?.() ?? false,
		// GUIOPTControls.js reads/writes the gameplay dictionary variables; boot
		// already restored persisted values into eng.dictionary.
		getOption: (name) => eng.dictionary.get(name) ?? gameplayOptionDefaults[name],
		setOption: (name, value) => eng.setGameplayOption(name, value),
		updateVolume: (type) => eng.guiScriptSvc().updateVolume(type),
		setFullScreen: (enabled) => eng.video.setFullscreenMode(enabled),
		// GUIINV/InventoryCommon seams: the top window is the inventory window here.
		getPC: () => eng.game.getSelectedPCSingle(),
		combatDetails: (pc, hand) => eng.combatDetails(pc, hand),
		canDualClass: (pc) => eng.canDualClass(pc)?.can ?? false,
		// DCMainDonePress numeric core (boot DualClass.js port): the GUI chain
		// saves picks, then asks the engine to switch the class.
		dualClass: (pc, className, options) => eng.dualClass(pc, className, options),
		canLevelUp: (pc) => eng.canLevelUp(pc)?.can ?? false,
		prepareLevelUp: (pc) => eng.prepareLevelUp(pc),
		onLevelUp: services.onLevelUp ? (pc) => services.onLevelUp(pc) : undefined,
		refresh: () => {
			const win = getScriptingView("WIN_INV", 0);
			if (win) updateInventoryWindow(win, windowServices);
		},
		inCombat: () => eng.evaluateString?.("ActuallyInCombat()") ?? false,
		useItem: (pc, slot) => eng.useItem(pc, slot, 0, 5),
		setGlobal: (name, _area, value) => eng.game.locals.set(name, value),
		// GUISAVE.py seams: the save slot list; writes/deletes use the transactional services above.
		getSaveGames: () => eng.getSaveGames(),
		openLoadWindow: openLoadList,
		// GUIOPTExtra.py:110–113 — the gem-<ini> text the "Hidden options" window lists.
		getIniText: (name) => eng.getIniText?.(name) ?? null,
		// GUILOAD.py:135–150 — the chosen slot reaches the host reload boundary.
		loadGame: (slot) => {
			if (!services.onLoadGame) {
				mainLogger.warning(
					"GUI",
					"GUILOAD.LoadGamePress: host load seam is unavailable for {}",
					slot?.getName?.() ?? slot,
				);
				return false;
			}
			return services.onLoadGame(slot);
		},
		// GemRB.GetWorldMap / CreateMovement / ExecuteString (GUIScript.cpp:2773–2789)
		// — the GUIWMAP travel pane's kernel seams.
		getWorldMap: (area) => eng.getWorldMap(area),
		createMovement: (area, entrance, direction) => eng.createMovement(area, entrance, direction),
		executeString: (text) => eng.evaluateString?.(null, text) ?? 0,
		// GemRB.ExecuteString on an acting PC (GUIScript.cpp:2694–2712) — the item
		// dialog (DialogItemWindow) needs `Myself` to be that actor.
		executeStringForActor: (actor, text) => eng.evaluateString?.(actor, text) ?? 0,
		getVar: (name) => eng.guiScript.getVar(name),
		setVar: (name, value) => eng.guiScript.setVar(name, value),
		setToken: (name, value) => eng.guiScript.setToken(name, value),
		// GameCheck.IsTOB (GameCheck.py:65–66) and GUIJRNL.py's chapter law.
		hasResource: (ref, type) => eng.gameData.exists(ref, type, true),
		// The GUI-script facade speaks the upstream Python binding names (GemRBMethods[],
		// GUIScript.cpp:12810–13136) — the engine's own facade installs them all
		// (installPythonBindings), so the host bag must answer to the same names.
		GetGameVar: (name) => eng.guiScript.getGameVar(name),
		SetGlobal: (name, context, value) => eng.guiScript.setGlobal(name, context, value),
		isTOB: isTOB(gameProbe),
		// The journal bindings (GUIScript.cpp:4985–5121) GUIJRNL.js reads and writes.
		GetJournalSize: (chapter, section) => eng.guiScript.getJournalSize(chapter, section),
		GetJournalEntry: (chapter, index, section) =>
			eng.guiScript.getJournalEntry(chapter, index, section),
		SetJournalEntry: (refOrText, section, chapter, feedback) =>
			eng.guiScript.setJournalEntry(refOrText, section, chapter, feedback),
		updateJournalNote: (ref, chapter, text) => eng.guiScript.updateJournalNote(ref, chapter, text),
		gameGetSelectedPCSingle: () => eng.game.getSelectedPCSingle(),
		gameGetFirstSelectedPC: () => eng.game.getFirstSelectedPC(),
		gameSelectPCSingle(selection) {
			const slot = Number.isInteger(selection) ? selection : selection?.InParty;
			if (!Number.isInteger(slot) || slot < 1) {
				mainLogger.warning("GUI", "GameSelectPCSingle received invalid party slot {}", slot);
				return false;
			}
			return eng.game.selectPCSingle(slot);
		},
		getSingleSelection,
		// GemRB.GetGameTime is SECONDS (GUIScript.cpp:4775–4782); the engine clock is ticks.
		getGameTime: () => Math.trunc(eng.game.gameTime / (eng.time?.defaultTicksPerSec || 15)),
		updatePortraitWindow: () => portraitBinding?.refresh() ?? false,
		closeContainerWindow: () => closeContainerWindow(windowServices),
		// GemRB.PlaySound (GUIScript.cpp:3738–3751) routes Records voice previews to speech.
		playSound: eng.guiScript.playSound,
		// GemRB.PlaySound (GUIScript.cpp:3738–3751) — defsound.2da index, GUI channel.
		playDefaultSound: (index) => eng.scriptRuntime?.playDefaultSound?.(index) ?? false,
	};
	/** The bag the ported GUI scripts are bound with (see the note on
	 * hostWindowServices): the host's seams over the engine facade, so a module
	 * reads the same upstream-spelled `svc.X` here as on a headless boot (r2070). */
	const windowServices = { ...eng.guiScriptSvc(), ...hostWindowServices };
	// RunFunction (Interface.cpp:754) calls a GUIScript's functions with no
	// arguments, so the host binds the facade once per HUD (r1053 bind site).
	bindContainer(windowServices);
	const hudServices = hud && {
		// Same one-facade law as windowServices above: the pane modules this bag is
		// bound into (MenuWindow, PortraitWindow, ActionsWindow) read the upstream
		// GemRB spelling, so the engine facade must be under them (r2070).
		...eng.guiScriptSvc(),
		...hud,
		// GameControlLocateActor (GameControl.cpp:1211–1220) → the host's locate seam.
		// GameControl::SetLastActor (GameControl.cpp:2808–2826) takes the Actor;
		// HoverEnd passes -1 (no actor → clears the highlight).
		locateActor: (pcID) => hud.locatePortrait?.(pcID >= 0 ? eng.game.findPC(pcID) : null),
		// PortraitWindow.py:325–351 SetIcons reads the dialog/store vars; the
		// level-up icon comes from LUCommon.CanLevelUp (core/LevelUp.js port).
		getVar: (name) => eng.guiScript.getVar(name),
		canLevelUp: (pc) => Boolean(eng.canLevelUp?.(pc)?.can),
		// GUICommonWindows.py:304–309 / :310–313 — portrait drags: swap party slots,
		// or hand the dragged item to the PC under the pointer.
		swapPortraits: (from, to) => eng.game.swapPCs?.(from, to),
		dropItemToPC: (pcID) => {
			const pc = eng.game.findPC(pcID);
			if (!pc) {
				mainLogger.warning("PortraitWindow", "OnDropItemToPC: no party member {}", pcID);
				return;
			}
			hud.giveItem?.(pc);
		},
		// GUICommonWindows.js ButtonDrag*Handler read these names (the shared
		// module-level DragButton store, GUICommonWindows.py:303–329)
		gameSwapPCs: (from, to) => eng.game.swapPCs?.(from, to),
		onDropItemToPC: (pcID) => {
			const pc = eng.game.findPC(pcID);
			if (!pc) {
				mainLogger.warning("PortraitWindow", "OnDropItemToPC: no party member {}", pcID);
				return;
			}
			hud.giveItem?.(pc);
		},
		// GUICommonWindows.py:331–359 (PortraitButtonOnPress / OnShiftPress) seams:
		// Game::SelectActor by party slot, Game::IsPCSelected, GameControl target mode
		// + PerformActionOn (GUIScript.cpp:6013–6027 GemRB_ActOnPC), and the single
		// selection while a top window's handler is active.
		gameSelectPC: (pcID, select, mode) => eng.game.selectActor(eng.game.findPC(pcID), select, mode),
		gameIsPCSelected: (pcID) => eng.game.selected?.includes(eng.game.findPC(pcID)) ?? false,
		getTargetMode: () => services.gameControl?.getTargetMode?.() ?? 0,
		actOnPC: (pcID) => {
			const pc = eng.game.findPC(pcID);
			if (!pc) {
				mainLogger.warning("GUICommonWindows", "ActOnPC: no party member {}", pcID);
				return;
			}
			services.gameControl?.performActionOn?.(pc);
		},
		gameSelectPCSingle: (pcID) => eng.game.selectPCSingle(pcID),
		// BG2:EE "Reveal Details" (PortraitWindow.js port addition): the right-pane
		// magnifier toggles persistent highlights in GameControl.
		toggleRevealDetails: () => services.gameControl?.toggleRevealDetails?.() ?? false,
		isRevealingDetails: () => services.gameControl?.revealDetails ?? false,

		gs: eng.guiScript,
		game: eng.game,
		isEE: eng.isEE,
		// GameCheck (GameCheck.py) — derived from the same `gameProbe` as windowServices
		// above, never hard-coded: a PST or IWD2 install must not be told it is BG2:EE
		// (rule 15; the two seams disagreed before r1702 H1).
		isBG1: isBG1(gameProbe),
		isBG2: isBG2(gameProbe),
		isIWD1: isIWD1(gameProbe),
		isIWD2: isIWD2(gameProbe),
		isPST: isPST(gameProbe),
		isBG2OrEE: isBG2OrEE(gameProbe),
		// HasHOW needs the resource probe, not just the game type (GameCheck.py:74–75).
		hasHOW: hasHOW({
			...gameProbe,
			hasResource: (ref, type) => eng.gameData.exists(ref, type, true),
		}),
		// MenuWindow.py:81 — `Gears` is SetupMenuWindowControls' own argument (MessageWindow
		// passes 1), not a game check; the HUD always calls it that way.
		gears: true,
		maxPartySize: 6,
		getFont,
		getAnimation: eng.cache.peekBamFactory,
		getHours: () => eng.time.getHour(eng.game.gameTime),
		isPaused: () => eng.isPaused(),
		getView: hudView,
		getPartySize: () => eng.game.getPartySize?.(false) ?? 0,
		// GameSetScreenFlags/GetGUIFlags (GS_* — Game::SetControlStatus, Game.cpp:1405)
		// are the saved pane flags; GameControlSetScreenFlags (SF_*) is the view's.
		setGUIFlags: (value, mode) => eng.game.setControlStatus(value, mode),
		getGUIFlags: () => eng.game.controlStatus,
		gameControlSetScreenFlags: (flag, mode) => eng.control.setScreenFlags(flag, mode),
		setVar: (name, value) => eng.guiScript.setVar(name, value),
		getSingleSelection,
		closeTopWindow: () => (hud.closeTop ? hud.closeTop() : closeTopWindow(hostWindowServices)),
		// Game::SetTimedEvent (Game.cpp:1673–1690) — RestPress's RealRestPress delay.
		setTimedEvent: (handler, count) => eng.game.setTimedEvent(handler, count),
		gamePause,
		// GemRB.GetGameTime is SECONDS (GUIScript.cpp:4775–4782); the engine clock is ticks.
		getGameTime: () => Math.trunc(eng.game.gameTime / (eng.time?.defaultTicksPerSec || 15)),
		// GemRB.RestParty (GUIScript.cpp:11597–11635): the { Error, ErrorMsg, Cutscene } dict.
		restParty: ({ checks, dream, hp }) => eng.guiScript.restParty(checks, dream, hp),
		runRestScripts: () => eng.guiScript.runRestScripts(),
		displayString: (ref, color) => eng.guiScript.displayString(ref, color),
	};

	// GUIScript ports keep the action wiring (MenuWindow.js/PortraitWindow.js);
	// the portrait face itself is a Button picture, drawn by Button::DrawSelf.
	const hudBinding = bindMenuWindow(menuWin, hudServices);
	const actionsBinding =
		actWin &&
		bindActionsWindow(actWin, {
			...hudServices,
			getString: (ref) => eng.getString(ref),
			gc: eng.control ?? services.gameControl,
			pressQuickWeapon: (actor, slot) => eng.pressQuickWeapon(actor, slot),
			spellCast: (actor, type, spell) => eng.spellCast(actor, type, spell),
			useItem: (actor, slot, header, force) => eng.useItem(actor, slot, header, force),
			// GemRB.PlaySound(ref) (GUIScript.cpp:3758–3775): ScreenAction preset, GUI channel
			playSound: (ref) =>
				getAudioPlayback()?.playPreset(ref, AudioPreset.SCREEN_ACTION, SFXChannel.GUI) ?? null,
		});
	const portraitBinding = bindPortraitWindow(partyWin, hudServices);
	eng.guiHooks.selectionChanged = () => selectionChanged(windowServices);
	// GUIWORLD runs against this manager and the host's current window pack
	// (boot dialogGuiSvc): LoadWindow(9, pack) lands in the same stack (r1102).
	eng.guiHooks.windowManager = manager;
	eng.guiHooks.windowPack = () => chuName;
	// Game::LoadMap runs LoadScreen through Interface::RunFunction (Game.cpp:869–872);
	// give it the same LoadWindow facade the HUD scripts already use.
	// The hooks stay the HOST's bag: the engine facade carries members (playMovie,
	// runGUIScript) that route back into these very hooks, so handing the facade to
	// the hook recursed (playGameMovie → windowServices.playMovie → playGameMovie).
	eng.guiHooks.windowServices = hostWindowServices;
	// Interface::RunFunction (the keymap/SetHotKey seam): ported GUIScripts run
	// against hudServices; windows the host still mirrors go through its action
	// dispatch (hud.invoke). Unmapped rows fall through and boot logs them.
	const keymapHandlers = hudServices && {
		"MenuWindow.RestPress": () => restPress(hudServices),
		// keymap.2da row Toggle_AI (Function column) — Button.SetHotKey repoints
		// OnPress to it (GUIScript.cpp:2986–2996), so the click routes here too.
		"MenuWindow.Toggle_AI": () => aiPress(1, hudServices),
		"MenuWindow.AIPress": () => aiPress(1, hudServices),
		"GUICommonWindows.CloseTopWindow": () => hudServices.closeTopWindow(),
		// GUIMA.py:170 — the authored farsight map page (GUIMAP:2) on the HUD.
		"GUIMA.ToggleMapWindow": (btn) => toggleMapWindow(windowServices, btn ?? null),
		// GUIJRNL.py:253 — the authored journal page pauses behind the top-window law.
		"GUIJRNL.ToggleJournalWindow": (btn) => toggleJournalWindow(windowServices, btn ?? null),
		// bg2/GUIINV.py:124 — the authored inventory page pauses behind the top-window law.
		"GUIINV.ToggleInventoryWindow": (btn) => toggleInventoryWindow(windowServices, btn ?? null),
		// GUIINV.py:125 — OpenInventoryWindow (portrait right-click on the main pane,
		// GUICommonWindows.py:306–309 selects the PC first).
		"GUIINV.OpenInventoryWindow": (btn) => openInventoryWindow(windowServices, btn ?? null),
		// GUIREC.py:218 — the authored records page pauses behind the top-window law.
		"GUIREC.ToggleRecordsWindow": (btn) => toggleRecordsWindow(windowServices, btn ?? null),
		// GUIOPT.py:104 — the authored options page (GUIOPT:2) pauses behind the top-window law.
		"GUIOPT.ToggleOptionsWindow": (btn) =>
			trackTop("options", toggleOptionsWindow(windowServices, btn ?? null)),
		// GUILOAD.py:169–175 — the keymap.2da Quick_Load row. The engine's GUILOAD
		// law picks the slot; the host supplies the load boundary it already uses for
		// LoadGamePress (a reload bound to the slot, GUILOAD.py:135–150) plus the
		// authored load screen, so no part of the law is re-implemented here.
		"GUILOAD.QuickLoadPressed": () =>
			quickLoadPressed({
				getSaveGames: () => eng.getSaveGames(),
				startLoadScreen: () => StartLoadScreen(windowServices),
				loadGame: (slot) => windowServices.loadGame(slot),
				// GemRB.EnterGame (GUIScript.cpp:355–358) is the reloaded page's own
				// boot with the save bound, so the host seam is the navigation already
				// queued by loadGame; nothing further is deferred here.
				enterGame: () => true,
			}),
		"GUIMG.ToggleSpellWindow": (btn) => {
			loadCommonTables({
				gameType: eng.gameType,
				loadTable: (name, silent) => eng.gameData.loadTable(name, silent),
				hasResource: (name, type) => eng.gameData.exists(name, type, true),
			});
			return toggleSpellWindow(btn ?? menuWin.getControl(5), windowServices);
		},
		"GUIPR.TogglePriestWindow": (btn) => {
			loadCommonTables({
				gameType: eng.gameType,
				loadTable: (name, silent) => eng.gameData.loadTable(name, silent),
				hasResource: (name, type) => eng.gameData.exists(name, type, true),
			});
			return togglePriestWindow(btn ?? menuWin.getControl(6), windowServices);
		},
	};
	if (keymapHandlers) {
		eng.guiHooks.runKeymapFunction = (moduleName, functionName, button = null) => {
			const handler = keymapHandlers[`${moduleName}.${functionName}`];
			if (!handler) return false; // boot logs the unhandled row (rule 12)
			handler(button);
			return true;
		};
	}

	return {
		manager,
		events,
		chuName, // debug: the resolved GUICommon window pack
		setGameWindowDisabled(disabled) {
			manager.gameWin.setDisabled(Boolean(disabled) || hasTopWindow());
		},
		toggleSpellbook(btn = menuWin.getControl(5)) {
			return trackTop("wizard", keymapHandlers["GUIMG.ToggleSpellWindow"](btn));
		},
		togglePriestSpellbook(btn = menuWin.getControl(6)) {
			return trackTop("priest", keymapHandlers["GUIPR.TogglePriestWindow"](btn));
		},
		toggleJournal(btn = menuWin.getControl(2)) {
			return trackTop("journal", keymapHandlers["GUIJRNL.ToggleJournalWindow"](btn));
		},
		// GUIMA.py menu control 1 — the authored map page.
		toggleMap(btn = menuWin.getControl(1)) {
			return trackTop("map", keymapHandlers["GUIMA.ToggleMapWindow"](btn));
		},
		// GUIOPT.py menu control 7 — the authored options page.
		toggleOptions(btn = menuWin.getControl(7)) {
			return keymapHandlers["GUIOPT.ToggleOptionsWindow"](btn);
		},
		// bg2/GUIINV.py:124 — the authored inventory page (no menu button; the
		// hotkey and portrait-button paths reach it with no pressed button).
		toggleInventory(btn = null) {
			return trackTop("inventory", keymapHandlers["GUIINV.ToggleInventoryWindow"](btn));
		},
		// GUIREC.py:218 menu control 4 (Stats) — the authored records page.
		toggleRecords(btn = menuWin.getControl(4)) {
			return trackTop("records", keymapHandlers["GUIREC.ToggleRecordsWindow"](btn));
		},
		/** GUISAVE.py:31–151 — the authored save screen on the HUD manager. The
		 * screenshot seam reads the live video right before the screen opens
		 * (GetGamePreview, GUIScript.cpp:4537–4548). */
		openSaveWindow() {
			return openSaveWindow(windowServices);
		},
		/** GUILOAD.py:22–67 — the authored load screen on the HUD manager. */
		openLoadWindow() {
			return openLoadList();
		},
		/** GUISTORE.py:166–260 — the authored store pane on the HUD manager: the
		 * service bar (GUISTORE:3) snaps below the shopping/steal top window. */
		async openStore(ref, actor = null, fromInventory = false, tab = undefined) {
			const session = await eng.openStoreSession(ref);
			if (!session) {
				mainLogger.warning("GUI", "OpenStoreWindow: store '{}' is unavailable", ref);
				return null;
			}
			const svc = {
				...windowServices,
				session,
				tab,
				storeRef: ref,
				inventoryMode: fromInventory,
				getBackpack: () => eng.slotLayout().backpack,
				leaveStore: () => eng.leaveStore(ref),
				// GUISTORE.py:1148 — ITM_F_CONTAINER needs `gamedata->Exists(resref,
				// IE_STO_CLASS_ID)` (GUIScript.cpp:9199–9204), i.e. the item's store file.
				storeExists: (name) => Boolean(eng.gameData?.exists?.(name, SClassID.IE_STO_CLASS_ID)),
				reopenInventory: () => trackTop("inventory", openInventoryWindow(windowServices)),
				playDefaultSound: (sound) => eng.scriptRuntime?.playDefaultSound?.(sound),
			};
			if (actor) svc.getPC = () => actor;
			return trackTop("store", openStoreWindow(svc));
		},
		getTopWindow,
		hasTopWindow,
		/** Which authored page holds WIN_TOP right now ("inventory", "records", …). */
		getTopPage() {
			if (getSaveWindow()) return "save";
			if (getLoadWindow()) return "load";
			const top = getTopWindow();
			if (!top) return null;
			if (topPage) return topPage;
			// A page the engine opened itself (e.g. GUILOAD.OnLoad reached through
			// SetNextScript) was never tracked by a host action: project the scripting group
			// the window was registered under (RegisterScriptableWindow, GUIFactory.cpp:14–22).
			const group = top.firstScriptingRef?.()?.scriptingGroup?.();
			return pageByGroup[group] ?? null;
		},
		closeTop() {
			const saveWindow = getSaveWindow();
			if (saveWindow?.hasFocus()) return saveWindow.close();
			const loadWindow = getLoadWindow();
			if (loadWindow?.hasFocus()) return loadWindow.close();
			const store = getScriptingView("WIN_STORE", 0);
			if (store && getTopWindow()?.hasFocus()) {
				topPage = null;
				return store.getControl(0)?.performAction(ControlAction.Click);
			}
			topPage = null;
			return closeTopWindow(windowServices);
		},
		hasModal: () => Boolean(manager.modalWindow()),
		/** InventoryCommon.OnDropItemToPC (InventoryCommon.py:161–171) — the party
		 * rail drop while the authored inventory page is up. */
		giveItem(pc) {
			if (!topPage || manager.modalWindow() || !getDraggedItem(eng.gameData)) return false;
			const inv = getScriptingView("WIN_INV", 0);
			if (!inv) {
				mainLogger.warning("GUI", "OnDropItemToPC: no inventory page for {}", pc?.Name ?? pc);
				return false;
			}
			onDropItemToPC(windowServices, pc);
			this.refresh();
			return true;
		},
		/** Selection refresh for the rail while an authored top page is open:
		 * GUIINV.py's UpdateInventoryWindow (TopIndex reset, GUIScript.cpp:8778) or
		 * GUIREC.py's UpdateRecordsWindow. */
		selectPC(pc) {
			if (!topPage) return false;
			eng.game.selectPCSingle(pc.InParty);
			if (topPage === "inventory") {
				getScriptingView("WIN_INV", 0)?.getControl(66)?.setValue(0);
				windowServices.refresh();
			} else if (topPage === "records") {
				const win = getTopWindow();
				if (win) updateRecordsWindow(win, windowServices);
			}
			this.refresh();
			return true;
		},
		menuWin,
		partyWin,
		msgWin,
		actWin,
		refresh() {
			hudBinding?.refresh();
			portraitBinding?.refresh();
			syncActionInput();
			messageBinding?.refresh();
			// Button.cpp:460–505 keeps the pressed frame through pointer tracking.
			if (actWin && manager.trackingWin !== actWin) actionsBinding?.refresh();
		},
		/** DisplayMarkupString's host seam: one message line into the authored pane. */
		appendMessage(text) {
			if (!messageBinding) return false;
			messageBinding.append(text);
			return true;
		},
		get messageArea() {
			return messageBinding?.area ?? null;
		},
		/** Whether the authored pack carries GUICommon window 8, i.e. Container.py
		 * can open the loot window on the canvas (Container.py:23–50; the host keeps
		 * its interim DOM LootWin only for packs without it). */
		hasContainerWindow: () => winIndexFor(CONTAINER_WINDOW_ID) >= 0,
		// Upstream only re-anchors windows on a video-mode change through a
		// GUIScript window reload (the WindowManager.cpp:66 TODO: "changing
		// screen size should adjust window positions too" — no live
		// repositioning); a canvas resize gets the same effect via a fresh
		// SetPosition pass (Window.cpp:262–280) after the manager's screen
		// Region (WindowManager.h:141) takes the new size.
		resize() {
			const size = services.getScreenSize?.();
			if (!size) return;
			manager.screen = new Region(0, 0, size.w ?? 0, size.h ?? 0);
			manager.gameWin.setFrame(manager.screen);
			menuWin.setPosition(WindowPosition.Left | WindowPosition.Vmid);
			partyWin.setPosition(WindowPosition.Right | WindowPosition.Vmid);
			if (msgWin && actWin) {
				msgWin.setPosition(WindowPosition.Bottom | WindowPosition.Hmid);
				actWin.setPosition(WindowPosition.Bottom | WindowPosition.Hmid);
				msgWin.setFrameOrigin(new Point(msgWin.frame.x, msgWin.frame.y - actWin.frame.h));
			}
		},
	};
}
