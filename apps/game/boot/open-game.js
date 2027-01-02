// SPDX-License-Identifier: GPL-2.0-or-later
// Opens one game in the page: its files, the engine, the menus, and the game with everything around it
// (packages/engine-docs/mechanics/runtime/boot-order.md).

import { bootEngine, isAnyEE, isBG2OrEE, LOG_LEVEL, mainLogger, SClassID } from "@gemrb-js/engine";
import { saveWorldMapHint } from "@gemrb-js/engine/GUIScripts/Start.js";
import {
	createCharacterExportServices,
	createGameClock,
	enterGame,
	gameConfig,
	gameFrame,
	MAX_FPS,
	mountEngine,
	readText,
	runMenus,
} from "@gemrb-js/host";
import { createWebFilms } from "@gemrb-js/platform-web/area-film";
import { webCompression } from "@gemrb-js/platform-web/compression";
import { createWebMovieFactory } from "@gemrb-js/platform-web/movies";
import { pathFinderWorkerFactory } from "@gemrb-js/platform-web/pathfinder-worker";
import { SaveFilesystem } from "@gemrb-js/platform-web/save-filesystem";
import { createTimeService } from "@gemrb-js/platform-web/time";
import {
	arrangeDebugParty,
	buildDebugSave,
	devEntryRecipe,
	findRecipe,
	recipeWorldMap,
	startArea,
} from "@gemrb-js/scenarios";
import { placeStatus, setPhase, setStatus, showLoading } from "../chrome/page-chrome.js";
import { bindVolumes } from "../chrome/volumes.js";
import { bindZoom } from "../chrome/zoom.js";
import { createCounters } from "../debug/counters.js";
import { bindDebugMoments } from "../debug/debug-moments.js";
import { mountLab } from "../debug/lab.js";
import { bindShortcuts } from "../debug/shortcuts.js";
import { bindSaveTransfer } from "../saves/debug-save-transfer.js";
import { createSaving } from "../saves/saving.js";
import { enemiesNear, warmUp } from "../warmup/warm-up.js";
import { bootEntry } from "./boot-entry.js";
import { goTo, session, startOver } from "./session.js";
import { FIRST_CONFIG, readStoredConfig, writeStoredConfig } from "./stored-config.js";

const byId = (id) => document.getElementById(id);
const LEVELS = {
	debug: LOG_LEVEL.DEBUG,
	message: LOG_LEVEL.MESSAGE,
	warning: LOG_LEVEL.WARNING,
	error: LOG_LEVEL.ERROR,
};

/** Puts the browser's storage in front of the game's files, for its saves. */
async function openSaves(gameFiles) {
	const without = (unavailable) => {
		mainLogger.warning("SaveGame", "{}", unavailable);
		return { saves: null, unavailable };
	};
	if (!navigator.storage?.getDirectory) return without("Browser storage is unavailable");
	const saves = new SaveFilesystem(gameFiles, {
		log: (level, message, data) =>
			mainLogger.event(LEVELS[level] ?? LOG_LEVEL.MESSAGE, "SaveStorage", data, "{}", message),
	});
	try {
		await saves.prepareSync();
		return { saves, unavailable: "" };
	} catch (error) {
		// rule 12: exempt — `without` logs it
		return without(`Browser saves unavailable: ${error.message}`);
	}
}

/** The engine on these files, with this page's screen and sound. */
async function startEngine({ files, saves, video, frame, clock, params, page, signal }) {
	const film = (ref) => eng.scheduler.getBytesSync(ref, SClassID.IE_WBM_CLASS_ID);
	const eng = await bootEngine({
		filesystem: saves ?? files,
		compression: webCompression,
		config: {
			...gameConfig({
				frame,
				settings: readStoredConfig() ?? FIRST_CONFIG,
			}),
			MultipleQuickSaves: params.get("multipleQuickSaves") === "1",
			// GemRB's least number. It starts up to eight, but those share one memory; each of these gets a copy of the map.
			PathfinderThreadsCount: 2,
		},
		video,
		makeMoviePlayer: createWebMovieFactory(
			page.screen.canvas,
			files.inner ?? files, // movies are streamed past the cache of the files
			signal,
			() => eng.dictionary.get("Volume Movie") ?? 100,
			{
				languagePath: () => eng.config.GameLanguagePath ?? "lang/en_US",
				readArchived: film,
				readMVE: (ref) => eng.scheduler.getBytesSync(ref, SClassID.IE_MVE_CLASS_ID),
			},
		),
		openAreaFilm: createWebFilms(film, document, signal),
		audio: page.audio.SDL, // boot.js InitAudio
		time: createTimeService(),
		getMilliseconds: clock.now,
		...createCharacterExportServices(saves),
		createPathFinderWorker: pathFinderWorkerFactory(page.pathWorker),
	});
	return eng;
}

/** `?scenario=<id>`: builds a prepared moment, saves it and opens that save as any other (`@gemrb-js/scenarios`). */
async function openScenario(eng, id, { saves, unavailable }) {
	if (!saves) throw new Error(`scenario ${id}: ${unavailable}`);
	setStatus(`Preparing ${id}…`);
	const slot = await buildDebugSave(eng, saves, id);
	const url = new URL(location.href);
	for (const key of ["scenario", "area", "debug", "hero", "campaign"]) url.searchParams.delete(key);
	url.searchParams.set("save", slot.getPath());
	const worldMap = saveWorldMapHint(recipeWorldMap(findRecipe(id)));
	if (worldMap) url.searchParams.set("saveWorldMap", worldMap);
	else url.searchParams.delete("saveWorldMap");
	goTo(url, "replace");
}

/** What the status line calls this campaign when its place has no name. */
function campaignLabel({ saved, debugMode, randomHero, pregame }) {
	if (saved) return "Saved campaign";
	if (debugMode) return "Test party";
	if (randomHero) return "New campaign · random hero";
	return pregame ? "New campaign" : "New campaign · provisional fighter (?chargen=0)";
}

/**
 * Runs the menus, or the way past them that the address names, until a game is entered
 * (packages/engine-docs/mechanics/runtime/boot-order.md): all of them end in HandleFlags' QF_ENTERGAME.
 * @returns {Promise<{ area: string, leader: object, saved: boolean, arrange?: Function, label: string } | null>}
 *   null when the player quit
 */
async function enterFromMenus(mounted, { params, saveConfig, way }) {
	const { eng, signal, windows } = mounted;
	const { debugMode, randomHero, pregame } = way;
	const saveSlot = params.get("save");
	if (pregame && !eng.hasStartFlow())
		// its menu would never open
		throw new Error(
			`no ported start flow for game type "${eng.gameType}" — open with ?chargen=0 for the provisional party`,
		);
	if (!pregame)
		eng.armDevStart(
			devEntryRecipe(eng, {
				saveSlot,
				debugMode,
				randomHero,
				campaign: params.get("campaign") ?? "",
				startArea: startArea(eng),
				saveWorldMap: params.get("saveWorldMap"),
				onSaveQueued: () => setStatus("Loading the saved campaign…"),
			}),
		);
	setStatus(pregame ? "Main menu" : "Starting the game…");
	setPhase("menu");
	window.__grbMenu = windows.manager; // the windows before there is a game
	let entry = null;
	try {
		entry = await runMenus(mounted, { saveConfig, signal });
	} catch (error) {
		if (!signal.aborted) throw error;
		mainLogger.debug("Boot", "Closed pre-game session failed: {}", error?.message ?? error);
	} finally {
		if (!entry || signal.aborted) {
			windows.manager.dispose();
			eng.cache.dispose();
		}
	}
	if (!entry) return null;
	const { pc: leader, saved } = entry;
	const label = campaignLabel({ saved, ...way });
	// Interface.cpp:864–876 enters the area of the first selected member
	if (saved) return { area: leader?.AreaName || eng.game.currentArea, leader, saved, label };
	if (debugMode) {
		const area = params.get("area") || startArea(eng);
		return { area, leader, saved, label, arrange: (map) => arrangeDebugParty(eng, map) };
	}
	if (!leader) throw new Error("Character generation did not enter the game");
	return { area: leader.AreaName, leader, saved, label }; // Game.cpp:396–434
}

/** The frame loop on the console: `grbDebug.pause()`, `.step(n)`, `.resume()`, `.stop()`, `.stats()`. */
function debugLoop({ loop }, video) {
	const { pause, step, stop, start } = loop;
	globalThis.grbDebug = { pause, step, stop, resume: start, stats: () => video.getStats() };
}

/**
 * @typedef {object} PageParts
 * @property {ReturnType<typeof import("../chrome/screen.js").createScreen>} screen
 * @property {object} audio the page's sound (`createSDLAudio`)
 * @property {URL} pathWorker the script of a thread that finds ways
 * @property {(eng: object, video: object, label: string, source: object) => Promise<void>} preparePictures
 * @property {(game: {id: string, type: string, label: string, source: object}) => void} opened hears which game it is
 */

/**
 * @param {object} files the game's files
 * @param {string} label the game's name
 * @param {{game?: string, imported?: string, play?: string}} source where a new page finds the same files
 * @param {string} id of the game in the library
 * @param {PageParts} page
 */
export async function openGame(files, label, source, id, page) {
	if (session.used) return startOver("game", source, { label });
	session.used = true;
	showLoading(label);
	const { screen } = page;
	const life = new AbortController();
	const { signal } = life;
	session.close = () => life.abort();
	const params = new URLSearchParams(location.search);
	const frame = gameFrame(params.get("frame"));
	// GemRB stops when its video driver cannot start (Interface::Init); so does this, with the reason on the page
	const video = await screen.open(frame, signal, id);
	setStatus("Reading the game files…");
	const storage = await openSaves(files);
	session.saves = storage.saves;
	const clock = createGameClock();
	const { saves } = storage;
	const eng = await startEngine({ files, saves, video, frame, clock, params, page, signal });
	window.__grbBoot = eng; // scripts/shot.mjs waits for it, and the menus are a game's usual first screen
	session.close = () => {
		life.abort();
		eng.close(); // a load that still runs refuses by itself (SAVELOAD24-F3)
	};
	page.opened({ id, type: eng.gameType, label, source });
	if (session.preparing) {
		session.preparing = false;
		return page.preparePictures(eng, video, label, source, id);
	}
	eng.dictionary.set("SeenIntroVideos", session.films); // no opening films again after a quit

	const saveConfig = () => writeStoredConfig(eng.getConfigText());
	const shortcuts = bindShortcuts(eng, params);
	bindVolumes(eng, saveConfig);
	const mounted = mountEngine(eng, video, {
		canvas: screen.canvas,
		frame,
		compression: webCompression,
		signal,
		missing: (area, error) => setStatus(`Area ${area} failed: ${error?.message ?? error}`),
	});
	screen.shows(mounted.windows.manager);
	const scenario = params.get("scenario");
	if (scenario) return openScenario(eng, scenario, storage);

	const rollsHeroes = isBG2OrEE(eng) || isAnyEE(eng);
	const way = bootEntry({ saveSlot: params.get("save"), params, rollsHeroes });
	const start = await enterFromMenus(mounted, { params, saveConfig, way });
	if (signal.aborted) return;
	if (!start) return startOver("welcome", source, { label, quit: true });
	setStatus(`Loading ${start.area.toUpperCase()}…`);

	/** The status line names the place as the world map does; most houses have no name there. */
	async function showPlace(area) {
		const caption = eng.getWorldMap(area)?.getAreaIndex(area).entry?.LocCaptionName;
		const place = caption === undefined ? "" : await readText(eng, caption);
		setStatus(placeStatus({ place, area, label: start.label, debug: way.debugMode }), {
			title: `${start.label} · ${area}`,
		});
	}
	const counters = createCounters(screen.stage, {
		budget: 1000 / MAX_FPS,
		parts: params.has("perf"),
		stats: (all) => window.__grbRenderStats(all),
	});
	const syncZoom = bindZoom(byId("zoom"), eng.control, () => screen.canvas.focus());
	const outlines = byId("highlight");
	const creatures = byId("highlight-creatures");
	let opening = true; // until the windows are open and the first moments of a fight are read
	let warm = null;
	const game = await enterGame(mounted, {
		clock,
		start,
		show: { markAll: () => creatures.checked, noFog: params.has("nofog") },
		page: {
			waits: () => (opening && enemiesNear(eng)) || saving.busy,
			begins(now) {
				counters.begins(now);
				syncZoom();
			},
			ticked: counters.ticked,
			drawn(times) {
				const finished = performance.now();
				screen.drawFilter();
				counters.drawn(times, finished);
				outlines.checked = eng.control.revealDetails; // the Tab key and the game's own button change it too
			},
			covered: (on) => screen.stage.classList.toggle("chu-top-window-open", on),
			leaves: (area) => setStatus(`Entering ${area}…`),
			async arrived(area) {
				shortcuts.showArea(area);
				await showPlace(area);
				await warm?.readyFight();
			},
			failed: (error) => setStatus(`Engine error — the game stopped: ${error?.message ?? error}`),
			ended: (exit) => startOver(exit ? "welcome" : "game", source, { label, quit: true }),
		},
	});
	const saving = createSaving(game, { ...storage, source });
	session.close = () => {
		life.abort();
		warm?.stop();
		counters.stop();
		game.close();
		eng.close();
	};
	outlines.onchange = () => {
		if (outlines.checked !== eng.control.revealDetails) eng.control.toggleRevealDetails();
	};
	shortcuts.showArea(game.area);
	shortcuts.inGame({ area: () => game.area, canLeave: way.debugMode || start.saved });
	bindSaveTransfer(game, saving);
	bindDebugMoments(eng, saving);

	game
		.openWindows({ saves, saveOperation: saving.save, onLoadGame: saving.load, saveConfig })
		.then(async (windows) => {
			if (!windows) return;
			screen.stage.classList.add("has-chu-hud");
			window.__grbHud = windows;
			warm = warmUp(eng, mounted.pack);
			await warm.readyFight();
		})
		.catch((error) => mainLogger.error("GUI", "Could not open authored HUD: {}", error.message))
		.finally(() => {
			opening = false;
		});
	game.draw();
	setPhase("playing");
	await showPlace(game.area);
	mountLab({
		signal,
		eng,
		getActor: () => eng.game.selected[0] ?? eng.game.pcs[0],
		setStatus,
	});
	counters.start();
	debugLoop(game, video);
	window.__grbDraw = game.draw; // a hidden page gets no frames
	window.__grbBusy = game.waits;
	window.__grbControl = eng.control; // the last one: it says that the game is ready (tests/pictures/src/stage.js)
	game.run();
}
