// SPDX-License-Identifier: GPL-2.0-or-later
// A game in a page, from the first menu to the end: what Interface::Main does upstream (Interface.cpp:1029–1100),
// with a canvas, a clock and files that a browser gives.
import {
	clearNextScript,
	getMusicLoop,
	getNextScript,
	getQuitFlag,
	mainLogger,
	Point,
	QuitFlags,
} from "@gemrb-js/engine";
import { createSDLInput } from "@gemrb-js/sdl/web";
import { createActions } from "./actions.js";
import { MAX_FPS } from "./config.js";
import { createFrameLoop } from "./frame-loop.js";
import { bindMessages, readText } from "./messages.js";
import { createPlaces } from "./places.js";
import { loadHudWindows, openHudCanvas, prepareHudWindowManager } from "./windows.js";
import { createWorldView } from "./world-view.js";

const REFRESH_MS = 100; // how often the bars around the game look at it

/**
 * Puts a booted engine on a canvas: its window stack with keys and mouse, the reading of places and what the game
 * says. The start menu, the making of a character and the game all use this one (Interface.cpp:853–884).
 * @param {object} eng boot result
 * @param {object} video the engine's video driver
 * @param {object} options
 * @param {HTMLCanvasElement} options.canvas
 * @param {{w: number, h: number}} options.frame
 * @param {object} options.compression
 * @param {AbortSignal} options.signal
 * @param {(area: string, error: Error) => void} [options.missing] a place cannot be read
 */
export function mountEngine(eng, video, { canvas, frame, compression, signal, missing }) {
	const places = createPlaces(eng, { compression, failed: missing });
	const messages = bindMessages(eng, { travel: places.request });
	const windows = prepareHudWindowManager(eng, {
		gameControl: eng.control,
		deferGameWindow: true, // there is no game yet
		getScreenSize: () => frame,
	});
	signal.addEventListener("abort", () => windows.manager.dispose(), { once: true });
	// The engine's own scripts ask for the same pack (GUICommon.py:21–71, MessageWindow.py:23).
	const pack = eng.getWindowPack();
	eng.guiHooks.windowPack = () => pack;

	// Interface::Init gives the driver the one EventMgr before the first frame (Interface.cpp:1086–1092,
	// Video.cpp:166–171), so menus and game read keys and mouse through SDLVideoDriver::PollEvents.
	createSDLInput(video.SDL, canvas, { signal });
	video.core = {
		config: eng.config ?? {},
		getGameControl: () => eng.control,
		// GetMoviePlayer (SDLVideo.cpp:135): while a movie plays the driver draws no windows and takes no events
		getMoviePlayer: () => eng.getMoviePlayer?.() ?? null,
		askAndExit: () => eng.askAndExit(),
		setPause: (on) => eng.setPause(on),
		pauseMusic: () => getMusicLoop()?.pause(), // SDL20Video.cpp:973–978
		resumeMusic: () => getMusicLoop()?.resume(),
	};
	video.setEventMgr(windows.events);
	return { eng, video, canvas, frame, signal, windows, pack, places, messages, missing };
}

/**
 * Goes to the place where an entered game begins. Nothing is drawn yet: then come `openWindows`, `draw` and `run`.
 * @param {ReturnType<typeof mountEngine>} mounted with a party in its engine (`runMenus`)
 * @param {object} options
 * @param {ReturnType<typeof import("./clock.js").createGameClock>} options.clock the one the engine was booted with
 * @param {{ area: string, leader?: object, saved?: boolean, arrange?: (map: object) => void }} options.start
 *   `saved` with its `leader`: a loaded game keeps its view and selection. `arrange` puts a party into the place.
 * @param {{ markAll?: () => boolean, noFog?: boolean }} [options.show]
 * @param {Partial<Page>} [options.page] what the page does with the game
 *
 * @typedef {object} Page
 * @property {() => boolean} waits whether the game stands still for something of the page
 * @property {(now: number) => void} begins a frame begins
 * @property {(ms: number) => void} ticked the engine made a step, in so many milliseconds
 * @property {(times: object) => void} drawn the picture is in the canvas (`WorldView.draw`)
 * @property {(covered: boolean) => void} covered whether a window lies over the game
 * @property {(area: string) => void} leaves the party goes to another place
 * @property {(area: string) => Promise<void>} arrived it is there; the clock stands still until this is done
 * @property {(error: Error) => void} failed the loop has stopped
 * @property {(exit: boolean) => void} ended the game is over; without `exit` its main menu comes next, in a new engine
 */
export async function enterGame(mounted, { clock, start, show, page = {} }) {
	const { eng, video, canvas, frame, signal, windows, pack, places, messages, missing } = mounted;
	const gc = eng.control;
	let hud = null; // the windows around the game
	let area = start.area.toUpperCase();
	let changing = false; // of place
	let ended = null;

	gc.setFrameSize(frame.w, frame.h);
	// Game.EnterGame runs MessageWindow.OnLoad (bg2/Game.py:20–24) before ChangeMap loads the leader's area
	// (Interface.cpp:868–874), so that the log is there when the end of the loading screen puts its hint into it
	// (LoadScreen.py:61–64).
	windows.windows = await loadHudWindows(eng, pack, windows, {
		onPaneChange: () => hud?.refresh(),
	}).catch((error) => {
		mainLogger.warning("GUI", "Could not load authored HUD windows: {}", error.message);
		return null;
	});
	await places.prepare(area);
	let map;
	if (start.saved) {
		if (eng.gameControl.changeMap(start.leader, true)) map = eng.game.getCurrentArea();
		gc.setScalePercent(eng.game.zoomLevel); // Interface.cpp:876, after ChangeMap has centered the view
	} else {
		map = eng.game.getMap(area, true);
		gc.setScalePercent(100, true);
	}
	if (!map) throw new Error(`area ${area} not found`);
	windows.activateGameWindow();
	await readNames();
	const world = createWorldView(eng, video, { canvas, frame, ...show });

	const party = eng.game.pcs;
	start.arrange?.(map);
	if (!start.saved) {
		const first = party.find((actor) => actor.getCurrentArea() === map);
		if (first) lookAt(first.Pos);
		eng.game.selectActor(null, false);
		for (const pc of party) eng.game.selectActor(pc, true);
	}

	/** Names of creatures are texts of the game, and getName answers at once: read them all. */
	function readNames() {
		const refs = map.actors.flatMap((actor) => [actor.creLongStrRef, actor.creShortStrRef]);
		return Promise.all(
			refs.filter((ref) => Number.isInteger(ref) && ref >= 0).map((ref) => readText(eng, ref)),
		);
	}
	/** MoveViewportTo(p, center) keeps the view inside the place (GameControl.cpp:1727–1795). */
	function lookAt({ x, y }) {
		gc.moveViewportTo(new Point(Math.trunc(x), Math.trunc(y)), true);
	}

	/** A window over the game takes its keys and stops scrolling (GameControl.cpp:1116–1124). */
	function syncWindows() {
		if (!hud) return;
		const top = Boolean(hud.hasTopWindow());
		hud.setGameWindowDisabled(top || hud.hasModal());
		if (top) {
			gc.scrollKeysDown = 0;
			gc.scrollKeysActive = 0;
			gc.applyKeyScrolling();
		}
		page.covered?.(top);
	}

	function draw() {
		const times = world.draw(ended ? null : map, () => {
			syncWindows();
			hud?.manager.drawWindows(video);
		});
		if (times) page.drawn?.(times);
	}

	// The engine has changed the place in its own step (GameControl.cpp:2726); the page follows.
	async function follow(ref) {
		changing = true;
		try {
			page.leaves?.(ref);
			places.forget(area);
			area = ref;
			map = eng.game.getCurrentArea();
			gc.overMe = null; // GameControl.cpp:2738
			await places.prepare(ref);
			await readNames();
			const pc = eng.game.getFirstSelectedPC(true) ?? party[0];
			if (pc?.Pos) lookAt(pc.Pos);
			await page.arrived?.(ref);
		} catch (error) {
			mainLogger.error("Map", "area {} was entered unprepared: {}", ref, error?.stack ?? error);
			missing?.(ref, error);
		} finally {
			changing = false;
		}
	}

	const waits = () => places.loading || changing || Boolean(page.waits?.());
	let refreshed = 0;
	function drawFrame(now) {
		page.begins?.(now);
		if (now - refreshed >= REFRESH_MS) {
			refreshed = now;
			hud?.refresh();
		}
		// Save and Load windows keep the time to the window under them (GUISAVE.py:31–93, GUILOAD.py:22–67); here
		// it stands still only for files (LOADFREEZE-1).
		if (waits()) {
			clock.stop();
			draw();
			return;
		}
		clock.go();
		const begun = performance.now();
		if (!ended) hud?.holdWorld();
		const advanced = eng.updateGameLoop();
		// The menu gets a new engine (ONEENGINE-1). Any script but Start, such as the list of saves after a
		// death, runs in this one: only the windows are left then.
		if (ended && (ended.exit || /^Start/i.test(getNextScript()))) {
			loop.stop();
			page.ended?.(ended.exit);
			return;
		}
		if (!ended && !places.loading) {
			const here = eng.game.currentArea?.toUpperCase();
			if (here && here !== area) void follow(here);
			if (advanced) page.ticked?.(performance.now() - begun);
		}
		draw();
	}

	const loop = createFrameLoop({
		maxFps: MAX_FPS,
		draw: drawFrame,
		failed(error, inARow, stopped) {
			mainLogger.error(
				"Host",
				"a frame failed in {} at {} ({} in a row): {}",
				eng.game?.currentArea,
				eng.game?.gameTime,
				inARow,
				error?.stack ?? error,
			);
			if (stopped) page.failed?.(error);
		},
	});

	eng.guiHooks.updateActionBar = () => hud?.refresh();
	eng.guiHooks.gameEnded = (exit) => {
		// loading a save ends a game too, but arms no script; the name of one that ran long ago stays
		if (!(getQuitFlag() & QuitFlags.CHANGESCRIPT)) clearNextScript();
		ended = { exit };
	};
	eng.onStoreOpen = (ref) => {
		if (hud)
			void hud.openStore(ref, null); // GUISTORE.py:166–260
		else mainLogger.warning("GUI", "OpenStoreWindow: no windows are open for the store '{}'", ref);
	};
	eng.onStoreClose = () => hud?.closeTop();

	return {
		eng,
		loop,
		draw,
		preview: world.preview,
		focus: () => canvas.focus({ preventScroll: true }),
		/** The windows around the game, null until `openWindows` is done. */
		get hud() {
			return hud;
		},
		get area() {
			return area;
		},
		/** Between two places, or reading one: nothing can be saved now. */
		get travels() {
			return places.loading || changing;
		},
		waits,
		/**
		 * @param {{ saves: object | null, saveOperation: Function, onLoadGame: Function, saveConfig: Function }} services
		 *   what the windows for saves and settings need from the page
		 * @returns {Promise<object | null>} null, with a warning, when the game has no such windows
		 */
		async openWindows(services) {
			const actions = createActions(eng, () => hud, {
				focus: () => canvas.focus({ preventScroll: true }),
				changed: syncWindows,
			});
			const busy = () => Boolean(hud?.hasTopWindow() || hud?.hasModal());
			hud = await openHudCanvas(
				eng,
				pack,
				{
					...services,
					hud: actions,
					gameControl: gc,
					getScreenSize: () => frame, // where windows stand (WindowManager.h:141, Window.cpp:262–280)
					bottom: {
						canUseActions: () => eng.canIssuePlayerCommand() && !busy(),
						onPaneChange: () => hud?.refresh(),
					},
					onLevelUp: (pc) => void eng.levelUp(pc).then(() => hud?.refresh()), // GUIREC.py:46
				},
				windows,
			);
			if (!hud) {
				mainLogger.warning("GUI", "Could not load authored HUD windows from {}", pack);
				return null;
			}
			if (hud.msgWin) messages.showIn(hud);
			else mainLogger.warning("GUI", "{} has no message window", pack);
			return hud;
		},
		run() {
			// the engine asks whether the pointer is over the world (GameControl's edge scrolling)
			gc.setPointerOverWorld(false);
			canvas.addEventListener("pointerenter", () => gc.setPointerOverWorld(true), { signal });
			canvas.addEventListener("pointerleave", () => gc.setPointerOverWorld(false), { signal });
			loop.start();
		},
		/** `~Interface` (Interface.cpp:676–699), after the last frame. */
		close() {
			loop.stop();
			windows.manager.dispose(); // WindowManager.cpp:78–86
			world.close();
			eng.dispose();
		},
	};
}
