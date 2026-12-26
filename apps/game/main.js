// GemRB.js boot host (docs/engine/mechanics/runtime/boot-order.md). Mounts a real game folder, boots the
// ported engine through the platform proxies, loads the starting area — the ENGINE draws it.
// Movies play through the web movie factory (`createWebMovieFactory`) and audio through
// `createSDLAudio` (:360); the silent device is `NullSound`, not this host. Actors draw through
// the engine's own `CharAnimations`, loaded on the first draw (:1321) — no host-drawn markers.
// SPDX-License-Identifier: GPL-2.0-or-later

import {
	ADIRF,
	ASI,
	avatarStance,
	BufferFormat,
	Button,
	bootEngine,
	Color,
	CoreSettings,
	clearNextScript,
	composeAreaView,
	FogMapData,
	Font,
	GEM_ERROR,
	GEM_OK,
	gameplayOptionDefaults,
	getFogRenderer,
	getMusicLoop,
	getNextScript,
	getQuitFlag,
	getWindowManager,
	getWorldMapNames,
	HCStrings,
	IE,
	isBG2OrEE,
	Label,
	LOG_LEVEL,
	logTo,
	MAX_ORIENT,
	MapDebugFlags,
	mainLogger,
	markupToPlainText,
	Point,
	parseBam,
	parseChu,
	QuitFlags,
	Region,
	SClassID,
	ScriptableType,
	SLOT_ONLYINVENTORY,
	seedInstance,
	setVideoDriver,
	TargetMode,
	TYPE_BY_EXT,
	talkBackgroundNames,
	WindowManager,
} from "@gemrb-js/engine";

// Engine log projection (docs/engine/mechanics/runtime/logging.md): every engine and host
// line is a LogEvent in mainLogger; `window.__grbLog` filters categories/levels
// live (saved in localStorage) and Debug tools › Log filter is the same as a form.
// ?grbLog=<level> overrides the global level for one page load.
const logParams = new URLSearchParams(location.search);
const logControl = createLogControl(mainLogger, {
	storage: (() => {
		try {
			return window.localStorage;
		} catch (err) {
			// rule 12: no storage means the log filter cannot persist — say so once.
			mainLogger.event(
				LOG_LEVEL.DEBUG,
				"Host",
				{ error: String(err?.message ?? err) },
				"localStorage unavailable; log filter will not persist",
			);
			return null;
		}
	})(),
	urlLevel: logParams.get("grbLog"),
	urlGeometry: logParams.get("debugGeometry"),
	onGeometryChange: () => redrawDebugGeometry(getWindowManager()),
});
/** Debug drawer › Test saves, and the same calls on the console as `__grbSaves`. */
function bindDebugSaves({ eng, saves, saveUnavailable, setStatus, runSave }) {
	const address = (id) => {
		const url = new URL(location.href);
		for (const key of ["save", "saveWorldMap", "area", "debug", "hero", "campaign"])
			url.searchParams.delete(key);
		url.searchParams.set("scenario", findRecipe(id).id);
		return url.toString();
	};
	const capture = async (name = `Debug ${eng.game.currentArea} ${eng.game.gameTime}`) => {
		if (!saves) throw new Error(saveUnavailable);
		const slot = await runSave(() => commitSave(eng, saves, name)); // null: the gate logged why
		if (slot) setStatus(`Saved as ${name}`);
		return slot && name;
	};
	window.__grbSaves = {
		list: () => SAVE_RECIPES.map(({ id, about }) => `${id}: ${about}`),
		open: (id) => goTo(address(id)),
		capture,
		snapshot: () => snapshotGame(eng),
	};
	const button = document.getElementById("debug-capture-save");
	button.disabled = !saves;
	const list = document.getElementById("debug-scenes");
	const make = (tag, props, ...inside) => {
		const node = Object.assign(document.createElement(tag), props);
		node.append(...inside);
		return node;
	};
	// Another number for each opening: the address names the fight, so it can be opened again.
	const fight = make("a", { href: "#", title: "random armour, weapons, spells and enemies" });
	fight.append(
		"Random fight",
		make("small", {}, "a new one each time; its number is in the address"),
	);
	fight.onclick = (event) => {
		event.preventDefault();
		window.open(address(`fight-${Math.floor(Math.random() * 100_000)}`), "_blank", "noopener");
	};
	if (!saves) list.replaceChildren(saveUnavailable);
	else
		list.replaceChildren(
			fight,
			...Object.entries(SAVE_RECIPE_GROUPS).map(([group, recipes]) =>
				make(
					"details",
					{},
					make("summary", {}, group, make("small", {}, String(recipes.length))),
					...recipes.map(({ id, about }) => {
						const name = id[0].toUpperCase() + id.slice(1).replaceAll("-", " ");
						const link = { href: address(id), target: "_blank", rel: "noopener", title: about };
						return make("a", link, name, make("small", {}, about));
					}),
				),
			),
		);
	button.onclick = () =>
		capture().catch((error) => {
			mainLogger.error("SaveGame", "Debug save failed: {}", error.message);
			setStatus(`Could not save: ${error.message}`);
		});
}

window.__grbLog = logControl;
mountLogPanel(document.getElementById("log-filter-rows"), logControl, mainLogger);
mountDebugGeometry(document.getElementById("debug-geometry"), logControl);
mountDebugDrawer();
mountPopover("settings-toggle", "settings-menu");
mountPopover("game-toggle", "game-menu");
mountRangeReadouts();

import { blockCache } from "@gemrb-js/platform-web/block-cache";
import { CachedFilesystem, ImportedFilesystem } from "@gemrb-js/platform-web/cache-filesystem";
import { createSDLAudio } from "@gemrb-js/platform-web/sdl-audio";
import { createSDLInput } from "@gemrb-js/platform-web/sdl-input";
import { createSDL } from "@gemrb-js/sdl";

// Debug handle: page-wide original-file block cache (stats.reads vs stats.fetches).
window.__grbBlockCache = blockCache;

import { createWebFilms } from "@gemrb-js/platform-web/area-film";
import { webCompression } from "@gemrb-js/platform-web/compression";
import { WebFilesystem } from "@gemrb-js/platform-web/filesystem";
import { HttpFilesystem } from "@gemrb-js/platform-web/http-filesystem";
import { SaveFilesystem } from "@gemrb-js/platform-web/save-filesystem";
import { createTimeService } from "@gemrb-js/platform-web/time";
import {
	canHoldEscape,
	createWebMovieFactory,
	fitCanvasToStage,
	setCanvasFullscreen,
} from "@gemrb-js/platform-web/video";
import { listAreaRefs } from "./area-list.js";
import { bootEntry } from "./boot-entry.js";
import { runCharGenScreen } from "./chargen-screen.js";
import { bindCreatureEdges, createIconLines } from "./creature-edges.js";
import {
	FIRST_MOVES,
	fightersNear,
	LAST_MOVES,
	movesOf,
	NEXT_MOVES,
	othersNear,
	warmFights,
} from "./creature-warmup.js";
import { SAVE_RECIPE_GROUPS, SAVE_RECIPES } from "./debug-save-recipes.js";
import { createDebugSaveTransfer } from "./debug-save-transfer.js";
import {
	buildDebugSave,
	commitSave,
	findRecipe,
	recipeWorldMap,
	snapshotGame,
} from "./debug-saves.js";
import { bindDetail } from "./detail.js";
import { devEntryRecipe, markSavedCampaign, standApart } from "./dev-entry.js";
import { createFightFiles, talkFiles } from "./fight-files.js";
import { bindFilmGrain } from "./film-grain.js";
import { installFineShapes } from "./fine-shapes.js";
import {
	createCharacterExportServices,
	gameFrame,
	loadHudWindows,
	openHudCanvas,
	prepareHudWindowManager,
} from "./gui-window.js";
import { createIconShadows } from "./icon-shadow.js";
import { mountLab } from "./lab.js";
import {
	createLogControl,
	mountDebugGeometry,
	mountLogPanel,
	redrawDebugGeometry,
} from "./log-console.js";
import {
	bindSwitch,
	explainSaveRefusal,
	gameName,
	mountDebugDrawer,
	mountPopover,
	mountRangeReadouts,
	openRefusal,
	placeStatus,
	reportBootFailure,
	setPhase,
	setStatus,
	showLoading,
	showRefusal,
} from "./page-chrome.js";
import { createPicturePool, DEFAULT_PICTURE_BYTES, SMALL_PICTURE_BYTES } from "./picture-cache.js";
import { openShelf, qualityOf, totals } from "./picture-shelf.js";
import { openPictureViewer } from "./picture-viewer.jsx";
import { count, megabytes } from "./prepare-dialog.js";
import { prepareGame } from "./prepare-game.js";
import { openPrepareWizard } from "./prepare-wizard.jsx";
import { createRenderStats, frameTimings, renderSummary } from "./render-stats.js";
import { noteRestart, opensItself, restartAddress, takeRestart } from "./restart.js";
import { createWorkerScale } from "./scale-client.js";
import { parseShaderParams } from "./shader-lib.js";
import { createShaderPost } from "./shader-post.js";
import { FIRST_SHADER, resolveShader, shaderRegistry } from "./shaders/index.js";
import { FIRST_CONFIG, readStoredConfig, writeStoredConfig } from "./stored-config.js";
import { forgetOldStores } from "./twin-store.js";
import { contentName, installWindowArt } from "./window-art.js";
import { artOfParty, artOfWindow, warmWindows } from "./window-warmup.js";

// The release check (tools/release-stage.mjs) takes the dice before anything rolls them, and
// measures the parts of windows.
window.__grbParts = { Button, Font, Label, Point };
globalThis.__grbTakeDice?.(seedInstance);
const canvas = document.getElementById("view");
// The engine Video over this canvas: the engine's port of GemRB's SDL 2 driver
// (plugins/SDLVideo/SDL20Video.js) on @gemrb-js/sdl's WebGL2 renderer (`&sdl=pixi`: the PixiJS
// renderer under the same SDL API, `&sdl=software` the software one). It is created at the
// start of boot(), before anything could take a 2d context on the canvas. The older
// canvas-2D and Pixi drivers are retired (audit-host-input-drivers HIN-2, rule 13).
let video = null;
let refitCanvas = null;

// --- GLSL post-processing over the rendered game canvas (host-only) ---
// A WebGL overlay canvas (shader-post.js) samples the game canvas every frame and runs
// libretro-style shaders over it. The SDL renderers preserve their drawing buffer, so the
// presented frame is readable; the overlay never takes a context on the game canvas itself.
for (const [id, on] of [
	["fullscreen", true],
	["fullscreen-exit", false],
])
	document.getElementById(id).addEventListener("click", () => {
		setCanvasFullscreen(canvas, on);
		canvas.focus();
	});
if (canHoldEscape()) {
	document.getElementById("fullscreen").title =
		"Fill the whole screen with the game (hold Esc to leave)";
	document.getElementById("fullscreen-exit").title = "Leave full screen (hold Esc)";
}
const picturePool = createPicturePool();
bindSwitch("large-picture-cache", "grb.largePictureCache", (on) => {
	picturePool.resize(on ? DEFAULT_PICTURE_BYTES : SMALL_PICTURE_BYTES);
});
let showRate = false;
let showStats = false;
let refreshCounters = null;
bindSwitch("frame-rate", "grb.frameRate", (on) => {
	showRate = on;
	refreshCounters?.();
});
bindSwitch("render-stats", "grb.renderStats", (on) => {
	showStats = on;
	refreshCounters?.();
});
let windowManager = null; // the running game's
const detail = bindDetail(new URLSearchParams(location.search), () => {
	if (!video) return; // the next game starts with it
	if (!video.setDetail(detail))
		mainLogger.warning("Host", "The sharpness of the picture could not be changed");
	refitCanvas?.(); // the canvas has other pixels now
	// windows keep their picture until something in them changes
	windowManager?.markAllDirty();
});
let shaderPost = null;
const shaderEl = document.getElementById("shader");
const SHADER_STORAGE_KEY = "grb.filter";
/** The first pages stored the filter at every start, chosen or not. Theirs was this one. */
const OLD_SHADER_KEY = "grb.shader";
const OLD_FIRST_SHADER = "sharp-bilinear-simple";

/** Persist the shader dropdown choice across reloads (best effort, logged on failure). */
function persistShaderChoice(value) {
	try {
		localStorage.setItem(SHADER_STORAGE_KEY, value);
	} catch (error) {
		mainLogger.warning("Config", "Could not save shader choice: {}", error.message);
	}
}

/** The filter the player chose last ("off" for none), or "" when they never did. */
function persistedShaderChoice() {
	try {
		const old = localStorage.getItem(OLD_SHADER_KEY) ?? "";
		return localStorage.getItem(SHADER_STORAGE_KEY) ?? (old === OLD_FIRST_SHADER ? "" : old);
	} catch (err) {
		// rule 12: the shader choice silently falls back to the registry default.
		mainLogger.event(
			LOG_LEVEL.DEBUG,
			"Host",
			{ error: String(err?.message ?? err) },
			"shader choice unreadable; using the default",
		);
		return "";
	}
}

/**
 * A URL override takes precedence over the player's saved filter.
 * The registry supplies the default on first use and when a filter has been removed.
 * Only the player's dropdown selection is persisted.
 */
const firstShader = () => {
	const asked = new URLSearchParams(location.search).get("shader");
	if (asked !== null) return asked;
	const kept = persistedShaderChoice();
	if (!kept) return FIRST_SHADER;
	if (kept === "off" || shaderRegistry.some(({ name }) => name === kept)) return kept;
	mainLogger.warning("Config", "The filter {} is no longer there; using {}", kept, FIRST_SHADER);
	return FIRST_SHADER;
};

/**
 * Apply a toolbar/`?shader=` selection: "off", a registry name ("crt-aperture") or a raw
 * shader URL. Logs every refusal/failure (rule 12) — never fails silently.
 *
 * @param {string} value
 */
async function applyShaderPost(value) {
	const log = (msg) => mainLogger.event(LOG_LEVEL.WARNING, "ShaderPost", {}, "{}", msg);
	if (!value || value === "off") {
		shaderPost?.setEnabled(false); // hide the overlay, never leave a frozen frame
		mainLogger.event(LOG_LEVEL.MESSAGE, "ShaderPost", {}, "post-processing off");
		return;
	}
	// The overlay samples the game canvas as a texture: both SDL renderers create their
	// context with preserveDrawingBuffer: true (packages/sdl/src/render/{webgl,pixi}.js), so
	// the presented frame stays readable after SDL_RenderPresent.
	try {
		const { passes, params: defaults, gamePixels } = await resolveShader(value);
		// The registry's per-shader defaults (e.g. CRT-Lottes with its warp off), then
		// any ?shaderParam= override on top.
		const overrides = {
			...defaults,
			...parseShaderParams(new URLSearchParams(location.search).getAll("shaderParam")),
		};
		if (!shaderPost)
			shaderPost = createShaderPost({
				sourceCanvas: canvas,
				shaders: passes,
				paramOverrides: overrides,
				gamePixels,
				density: () => video?.density ?? 1,
				presented: () => sdl.presented,
				log,
			});
		else shaderPost.setShader(passes, overrides, gamePixels); // reuse the overlay/WebGL context
		shaderPost.setEnabled(true);
		if (shaderPost.error) log(shaderPost.error);
		else
			mainLogger.event(
				LOG_LEVEL.MESSAGE,
				"ShaderPost",
				{ shaders: shaderPost.names },
				"post-processing on: {}",
				shaderPost.names.join(", "),
			);
		window.__grbShader = shaderPost; // console handle: __grbShader.setParam("MASK_STRENGTH", 0.5)
	} catch (error) {
		log(`shader "${value}" failed to load: ${error.message}`);
		if (shaderEl) shaderEl.value = "off";
	}
}
if (shaderEl) {
	// Dropdown lists registry shaders ordered by GPU cost (cheapest first).
	for (const s of shaderRegistry) {
		const opt = document.createElement("option");
		opt.value = s.name;
		opt.textContent = s.label;
		opt.title = s.url;
		shaderEl.appendChild(opt);
	}
	shaderEl.value = firstShader(); // the settings tell the truth before a game is open
	shaderEl.onchange = () => {
		persistShaderChoice(shaderEl.value);
		applyShaderPost(shaderEl.value);
	};
}
bindFilmGrain(document.getElementById("stage"), new URLSearchParams(location.search));
/** Opaque black for the replace-fill bases (host paint constants). */
const MAX_FPS = 60; // the frame loop's cap, also GemRB's CapFPS
const READY_FIGHT_MS = 700; // the most a fight's files may hold up entering a place
const BLACK = { r: 0, g: 0, b: 0, a: 255 };
const time = createTimeService();

/** Audio output: SDL2 + SDL_mixer (@gemrb-js/sdl) on Web Audio, so GemRB's plugins/SDLAudio is the
 * driver (rule 23). The AudioContext may start suspended until a user gesture; resume it on
 * the first pointer or key input. */
/** The page's one SDL library (rule 23): SDLAudio and SDLVideo link the same instance, as
 * GemRB links one libSDL2 — one tick base, one subsystem table, one error string
 * (audit-sdl-proxy-round2 SWA-13). The video side attaches its hooks at boot. */
const sdl = createSDL({
	log: (msg) => mainLogger.event(LOG_LEVEL.ERROR, "SDL", {}, "{}", msg),
});
const sdlAudio = createSDLAudio({
	SDL: sdl,
	log: (level, msg) =>
		mainLogger.event(
			level === "error" ? LOG_LEVEL.ERROR : LOG_LEVEL.WARNING,
			"Audio",
			{},
			"{}",
			msg,
		),
});
window.__grbAudio = sdlAudio; // console handle: __grbAudio.SDL.Mix_Playing(-1) counts busy channels
for (const type of ["pointerdown", "keydown"]) {
	window.addEventListener(type, () => sdlAudio.resume(), { once: true });
}

/** Drop all sprite data from the previous area/frame batch before loading a new one. */
function cleanupSprites() {
	warnedResources.clear(); // re-diagnose missing resources for the new area
}

// Dedup'd missing-resource diagnostics: silent marker fallbacks hid broken art
// (e.g. AR0604 girl/boy bodies). Warn once per unique resource so the dev console
// surfaces missing sprites/animations without per-frame spam.
// The set is cleared per area (cleanupSprites) so each area re-reports its gaps, and
// at each boot, so a second Open re-reports what the first one already did instead of
// inheriting its suppression (RB-R25-5, r2115).
const warnedResources = new Set();
const warnMissing = (msg) => {
	if (warnedResources.has(msg)) return;
	warnedResources.add(msg);
	mainLogger.warning("CharAnimations", "missing resource: {}", msg);
};

let activeKeyboard = null;
let activeTeardown = null; // stops the frame loop and disposes the engine (audit H-1)
let activeSaves = null;

/** This page has had its engine: the next one gets a new page (ONEENGINE-1, restart.js). */
let engineUsed = false;
let startingOver = false;
/** What the page before left: where to go, and the opening films seen. */
const restarted = takeRestart();
/** Whether this page goes into a game by itself, or waits on the welcome screen. */
const opens = opensItself(restarted, location.search);
/** Another moment of the game on a new page, which goes there by itself. */
function goTo(address, how = "assign") {
	noteRestart({ to: "game" });
	location[how](address.toString());
}

/**
 * End the engine and begin again on a new page, so that nothing of it is left to act twice.
 * @param {"welcome"|"game"} to
 * @param {{game?: string, imported?: string}} source
 */
async function startOver(to, source, { label = "", again = false, quit = false } = {}) {
	if (startingOver) return;
	startingOver = true;
	if (to === "welcome") setPhase("welcome");
	else showLoading(label);
	// The studio's film (1) is not shown again to somebody who quit; another game shows its own.
	const films = quit ? (window.__grbBoot?.dictionary?.get("SeenIntroVideos") ?? 0) | 1 : 0;
	try {
		await activeSaves?.whenIdle(); // a save that is being written is finished first
		activeKeyboard?.abort();
		activeTeardown?.(); // silence and stillness until the new page is there
		// An in-flight load of that engine refuses on *its own* lifetime (SAVELOAD24-F3, r2114).
		window.__grbBoot?.close?.();
	} catch (error) {
		mainLogger.warning("Host", "Closing the game failed: {}", error?.message ?? error);
	}
	noteRestart({ to, films });
	location.replace(restartAddress(location.href, source, again));
}

/** Set by the title page's button: the next game that opens enlarges its pictures and does not begin. */
let preparing = opens && new URLSearchParams(location.search).get("prepare") === "1";
/** What the browser keeps already; null when it refuses. */
const shelfOfPictures = () =>
	openShelf().catch((error) => {
		mainLogger.warning("Pictures", "The kept pictures cannot be read: {}", error?.message ?? error);
		return null;
	});
async function showPictures() {
	const shelf = await shelfOfPictures();
	if (shelf) openPictureViewer(document.getElementById("pictures-dialog"), shelf);
	else setStatus("The kept pictures cannot be read.");
}
async function preparePicturesOf(eng, label, source) {
	const { kinds, run } = prepareGame(eng, video);
	const entries = (await shelfOfPictures())?.entries ?? [];
	const kept = totals(entries);
	const wizard = openPrepareWizard(
		document.getElementById("prepare-dialog"),
		kinds.map((kind) => ({ ...kind, ready: kept.get(kind.id) })),
		{
			close: (play) => startOver(play ? "game" : "welcome", source, { label, quit: !play }),
			look: showPictures,
		},
		{ quality: qualityOf(entries) },
	);
	const { end } = await run(await wizard.chosen, wizard).catch((error) => {
		mainLogger.error("Prepare", "Preparing pictures failed: {}", error?.stack ?? error);
		return { end: "failed" };
	});
	wizard.end(end);
}

async function boot(gameFilesystem, label, source = {}) {
	if (engineUsed) return startOver("game", source, { label });
	engineUsed = true;
	showLoading(label);
	const keyboard = new AbortController();
	activeKeyboard = keyboard;
	let loopCtl = null; // assigned when the frame loop is armed; teardown reads it
	let stopWarmup = () => {}; // the art of the windows and the movements of creatures, loaded in idle time
	let readyFight = async () => {}; // the same for the first moments of a fight, while the clock stands still
	let opening = true; // until the windows are open and that is done
	const here = () => eng.game.getCurrentArea()?.actors ?? [];
	const fighters = () => fightersNear(eng.game.pcs, here());
	const enemiesNear = () => fighters().length > eng.game.pcs.length;
	const params = new URLSearchParams(location.search);
	const saveSlot = params.get("save");
	const videoMode = gameFrame(params.get("frame"));
	// The SDL driver must exist before anything grabs a 2d context on `canvas`. GemRB stops
	// when its video driver cannot start (Interface::Init returns GEM_ERROR); so does boot,
	// through reportBootFailure (rule 12).
	if (!video) {
		const { createSDLVideo } = await import("@gemrb-js/platform-web/sdl-video");
		// The frame is the video mode; CoreSettings defaults stand in for
		// GemRB.cfg (ScaleQuality "best", GamepadSupport 1 — InterfaceConfig.h)
		video = await createSDLVideo(canvas, {
			backend: params.get("sdl") ?? "webgl",
			SDL: sdl,
			width: videoMode.w,
			height: videoMode.h,
			density: detail.density,
			sharp: detail.sharp,
			config: new CoreSettings(),
		});
		const redraw = () => windowManager?.markAllDirty();
		const caches = {};
		const workers = {};
		const shadows = createIconShadows(
			video,
			contentName,
			picturePool,
			undefined,
			createWorkerScale("shadows", (why) => mainLogger.warning("IconShadows", "{}", why)),
		);
		// ?iconlines=0, for pictures of the game as it was drawn in 2000 (npm run release:check)
		const lined = params.get("iconlines") !== "0";
		const stopEdges = bindCreatureEdges(video, params, {
			Button: lined ? Button : null,
			caches,
			pool: picturePool,
		});
		keyboard.signal.addEventListener("abort", stopEdges, { once: true });
		installFineShapes(video);
		installWindowArt(video, detail, redraw, {
			Button,
			WindowManager,
			line: lined ? createIconLines(video, caches) : null,
			caches,
			pool: picturePool,
			shadows,
		});
		forgetOldStores((why) => mainLogger.warning("PictureStore", why));
		window.__grbRenderStats = createRenderStats(video, caches, workers, picturePool);
		console.info("SDL video driver active", video.getStats());
	}
	// Video.cpp:54–69 uses one video mode for the world and CHU placements.
	// Viewport changes only affect the host letterbox.
	const stage = document.getElementById("stage");
	const { w: frameWidth, h: frameHeight } = videoMode;
	if (video.screenSize.w !== frameWidth || video.screenSize.h !== frameHeight) {
		if (video.resize) video.resize(frameWidth, frameHeight);
		else
			mainLogger.error(
				"Boot",
				"{} video mode {}x{} differs from the {}x{} frame and the driver cannot resize",
				video.backend,
				video.screenSize.w,
				video.screenSize.h,
				frameWidth,
				frameHeight,
			);
	}
	// Fit the video mode, not the canvas: boot resizes the canvas only when it creates the display.
	const fitCanvas = () => fitCanvasToStage(canvas, stage, videoMode, video.density);
	refitCanvas = fitCanvas;
	fitCanvas();
	// ?shader=<name|url> pre-selects a post-processing shader (the toolbar dropdown
	// mirrors it); without the param, restore the last persisted choice. Applied as soon
	// as the video mode is set, so the start menu, chargen and loading screens are
	// post-processed too (the chain draws on its own frame tick, shader-post.js).
	const initialShader = firstShader();
	if (!shaderPost && initialShader && initialShader !== "off") {
		if (shaderEl) shaderEl.value = initialShader;
		await applyShaderPost(initialShader);
	}
	const viewportObserver = new ResizeObserver(fitCanvas);
	viewportObserver.observe(stage);
	keyboard.signal.addEventListener("abort", () => viewportObserver.disconnect(), { once: true });
	const worldMap = saveSlot && params.get("saveWorldMap") === "WORLDM25" ? "WORLDM25" : "WORLDMAP";
	const loadButton = document.getElementById("load-game");
	const saveButton = document.getElementById("save-game");
	loadButton.disabled = true;
	saveButton.disabled = true;
	saveButton.onclick = null;
	setStatus("Reading the game files…");
	let saves = null;
	let saveUnavailable = "Browser storage is unavailable";
	if (navigator.storage?.getDirectory) {
		try {
			const levels = {
				debug: LOG_LEVEL.DEBUG,
				message: LOG_LEVEL.MESSAGE,
				warning: LOG_LEVEL.WARNING,
				error: LOG_LEVEL.ERROR,
			};
			const overlay = new SaveFilesystem(gameFilesystem, {
				log: (level, message, data) =>
					mainLogger.event(levels[level] ?? LOG_LEVEL.MESSAGE, "SaveStorage", data, "{}", message),
			});
			await overlay.prepareSync();
			saves = overlay;
			activeSaves = saves;
		} catch (error) {
			saveUnavailable = `Browser saves unavailable: ${error.message}`;
			mainLogger.warning("SaveGame", "{}", saveUnavailable);
		}
	}
	const filesystem = saves ?? gameFilesystem;
	cleanupSprites(); // free the previous area's decoded frames before loading a new one
	let suspendedAt = null;
	let suspendedMs = 0;
	// GemRB's one clock: GetMilliseconds feeds the timer deque, and Timer.h:26–29
	// computes its fire date from the same clock. performance.now() would put the
	// sweep on a different epoch than the engine's timers (nothing ever fires).
	const gameClock = () => (suspendedAt ?? Date.now()) - suspendedMs;
	const suspendClock = () => {
		suspendedAt ??= Date.now();
	};
	const resumeClock = () => {
		if (suspendedAt !== null) suspendedMs += Date.now() - suspendedAt;
		suspendedAt = null;
	};
	const eng = await bootEngine({
		filesystem,
		compression: webCompression,
		config: {
			// GemRB.cfg Width/Height (InterfaceConfig.h:81–82): upstream builds the display
			// from these (Interface.cpp:458–466), so GetSystemVariable(SV_WIDTH/SV_HEIGHT)
			// always names the real screen. The host's display is the frame above; leaving
			// them unset reported 640×480 on a larger screen, and GUIOPTExtra's
			// full-screen "Hidden options" window shrank to 640×480 and scrolled its content
			// out of view.
			Width: frameWidth,
			Height: frameHeight,
			// The frame loop's own cap (FRAME_MS). The edge-scroll step is per frame
			// (Interface.cpp:996–1013); without the cap it came from the display rate, measured once
			// and far too low on a page that opened in the background (RV58-3).
			CapFPS: MAX_FPS,
			worldMap,
			globalScript: worldMap === "WORLDM25" ? "BALDUR25" : "BALDUR",
			MultipleQuickSaves: params.get("multipleQuickSaves") === "1",
			iniText: readStoredConfig() ?? FIRST_CONFIG,
			OverheadFont: "NORMAL", // speech over heads in the message window's lettering, not Tahoma
		},
		video,
		makeMoviePlayer: createWebMovieFactory(
			canvas,
			gameFilesystem.inner ?? gameFilesystem, // Stream original media past the byte cache.
			keyboard.signal,
			() => eng.dictionary.get("Volume Movie") ?? 100,
			{
				languagePath: () => eng.config.GameLanguagePath,
				readArchived: (ref) => eng.scheduler.getBytesSync(ref, SClassID.IE_WBM_CLASS_ID),
			},
		),
		openAreaFilm: createWebFilms(
			(ref) => eng.scheduler.getBytesSync(ref, SClassID.IE_WBM_CLASS_ID),
			document,
			keyboard.signal,
		),
		audio: sdlAudio.SDL, // the SDL library the SDLAudio plugin links (boot.js InitAudio)
		time,
		getMilliseconds: gameClock,
		...createCharacterExportServices(saves),
	});
	// The debug handle exists as soon as the engine does: the pre-game phase (campaign menu →
	// chargen) is the host's DEFAULT screen and never reaches the world-boot assignment far below,
	// so a tool waiting on `__grbBoot` (scripts/shot.mjs) reported "boot never happened" on a
	// perfectly healthy boot (r2208, R20-CO-04).
	window.__grbBoot = eng;
	if (preparing) {
		preparing = false;
		return preparePicturesOf(eng, label, source);
	}
	eng.dictionary.set("SeenIntroVideos", restarted.films); // no opening films again after a quit
	// Rule 12 (r1702 J4): a failed TLK prefetch is reported, never swallowed into an empty
	// string that then reads like real (empty) game text.
	const prefetchOrEmpty = (ref) =>
		eng.prefetchString(ref).catch((error) => {
			mainLogger.event(
				LOG_LEVEL.WARNING,
				"Host",
				{ strRef: ref },
				"prefetchString({}) failed: {}",
				ref,
				error?.message ?? error,
			);
			return "";
		});

	// Dev mode: the area switcher is usable from boot on — even on the campaign
	// menu and during character creation (it reloads into a debug party there).
	const areasEl = document.getElementById("areas");
	const areaRefs = listAreaRefs(eng.key.resources.values(), TYPE_BY_EXT.are);
	// rule 12: an empty picker is a failure (it once went empty silently when the KEY
	// index key format changed), so it names itself in the dev console.
	if (!areaRefs.length)
		mainLogger.warning(
			"Host",
			"Area picker: no ARE resources in the KEY index ({} entries)",
			eng.key.resources.size,
		);
	areasEl.replaceChildren(
		...areaRefs.map((ref) =>
			Object.assign(document.createElement("option"), { value: ref, textContent: ref }),
		),
	);
	const requestedArea = params.get("area")?.toUpperCase();
	if (requestedArea && areaRefs.includes(requestedArea)) areasEl.value = requestedArea;
	areasEl.disabled = areaRefs.length === 0;
	areasEl.onchange = () => {
		const url = new URL(location.href);
		url.searchParams.delete("save");
		url.searchParams.delete("hero");
		url.searchParams.set("debug", "1");
		url.searchParams.set("area", areasEl.value);
		goTo(url);
	};
	// Skip the creation windows: a new campaign with a random hero (?hero=random).
	const randomHeroButton = document.getElementById("random-hero");
	randomHeroButton.hidden = false;
	randomHeroButton.onclick = () => {
		const url = new URL(location.href);
		for (const key of ["save", "debug", "area"]) url.searchParams.delete(key);
		url.searchParams.set("hero", "random");
		goTo(url);
	};
	const getGameplayOption = (name) =>
		name === "Difficulty Level"
			? eng.game.difficulty
			: (eng.dictionary.get(name) ?? gameplayOptionDefaults[name]);
	const saveGameplayConfig = () => writeStoredConfig(eng.getConfigText());
	// Volume dropdowns — GUIOPT "Volume Music" / "Volume SFX" dictionary entries
	// (GUIOPT.py:286–338): setGameplayOption writes the dictionary the engine's
	// AudioSettings reads (AudioSettings.cpp:87–93,181–198). Music volume is
	// re-applied live on every MusicLoop tick (MusicLoop.cpp:96); SFX volume is
	// picked up by each newly played sound.
	for (const [elId, optionName] of [
		["vol-music", "Volume Music"],
		["vol-sfx", "Volume SFX"],
	]) {
		const el = document.getElementById(elId);
		el.value = String(getGameplayOption(optionName));
		el.dispatchEvent(new Event("input")); // refresh the slider's % readout (host chrome)
		el.onchange = () => {
			const value = Number(el.value);
			if (!Number.isSafeInteger(value)) {
				mainLogger.warning("Host", "{}: ignoring non-integer volume {}", optionName, el.value);
				return;
			}
			eng.setGameplayOption(optionName, value);
			saveGameplayConfig();
		};
	}
	offerImport(label); // the browser-storage copy offer (CachedFilesystem sources only)
	if (source.imported) playCopyButton.hidden = true; // already playing it
	// Combat feedback strings (DisplayMessage seams): prefetch the handful of TLK
	// entries the hit chain emits so the sync getString seam resolves them.
	await Promise.all(
		[
			HCStrings.AttackRoll,
			HCStrings.AttackRollLeft,
			HCStrings.Hit,
			HCStrings.Miss,
			HCStrings.CriticalHit,
			HCStrings.CriticalMiss,
			HCStrings.ConcealedMiss,
			HCStrings.Death,
			HCStrings.ActionAttack,
		].map((s) => prefetchOrEmpty(s)),
	);
	// No DOM in the game view (owner directive): game log lines go to the dev-console
	// logger, shown in the debug drawer's Log tab.
	// Area travel (GemRB GameControl::ChangeMap + Map::MoveToNewArea). The engine
	// enters areas synchronously from the cache; the host prefetches a destination
	// (floor + searchmap + ARE) on the travel-unavailable seam, then the engine's
	// per-tick ChangeMap enters it and the host swaps its view (swapToArea below).
	const preparedViews = new Map(); // REF -> composeAreaView result
	const pendingLoads = new Map(); // REF -> in-flight prepare promise (dedup)
	const failedLoads = new Map(); // REF -> error; do not retry a failed script every tick
	async function prepareArea(ref) {
		const key = ref.toUpperCase();
		if (preparedViews.has(key)) return preparedViews.get(key);
		if (pendingLoads.has(key)) return pendingLoads.get(key);
		const task = (async () => {
			// Game::GetMap(..., change) → area->ChangeMap(IsDay()): extended-night areas load their night
			// tileset at entry. The tileset is not swapped live when dusk falls while you stay in the area.
			const view = await composeAreaView({
				scheduler: eng.scheduler,
				name: key,
				night: !eng.game.isDay(),
				compression: webCompression,
				floor: false, // the engine draws the terrain (TileMap)
				loadTable: (name) => eng.gameData.loadTable(name),
			});
			eng.cache.setSearchmap(key, view.searchmap);
			if (!(await eng.cache.prefetchArea(key))) throw new Error(`missing area ${key}`);
			preparedViews.set(key, view);
			return view;
		})();
		pendingLoads.set(key, task);
		try {
			return await task;
		} finally {
			pendingLoads.delete(key);
		}
	}
	const requestDestination = (ref) => {
		const key = ref.toUpperCase();
		if (failedLoads.has(key)) return "failed";
		if (preparedViews.has(key)) return "ready";
		if (!pendingLoads.has(key)) {
			mainLogger.event(
				LOG_LEVEL.MESSAGE,
				"Map",
				{ category: "travel", area: key },
				"loading area {}",
				key,
			);
			prepareArea(key).catch((err) => {
				failedLoads.set(key, err);
				mainLogger.event(
					LOG_LEVEL.ERROR,
					"Map",
					{ category: "travel", area: key, error: String(err?.stack ?? err) },
					"area {} failed to load: {}",
					key,
					err?.message ?? err,
				);
				setStatus(`Area ${key} failed: ${err?.message ?? err}`);
			});
		}
		return "pending";
	};
	eng.game.services.prepareScriptTravel = requestDestination;
	// GUIWMAP issues CreateMovement once. Reuse the script travel loader and
	// give that caller the completion of the same in-flight preparation.
	eng.game.services.prepareArea = (ref) => {
		const status = requestDestination(ref);
		return status === "pending" ? pendingLoads.get(ref.toUpperCase()) : status === "ready";
	};
	// Speaker color ladder (GemRB getSpeakerColor / RGBAColor.h EA ladder): party
	// green, hostile red, neutral amber, system grey.
	const speakerColor = (a) => {
		if (!a) return "#9aa0b4";
		if (a.InParty) return "#70e070";
		// getStat is abstract on non-Actor scriptables (InfoPoint/Trigger throw).
		const ea = a.Type === ScriptableType.ST_ACTOR ? a.getStat(IE.IE_EA) : 0;
		if (ea >= IE.EA_EVILCUTOFF) return "#ff9090";
		return "#ffd080";
	};
	const logLine = (text, actor = null, kind = "game") => {
		const name = actor?.getName?.() || actor?.creResRef || actor?.getScriptName?.() || null;
		const color = speakerColor(actor);
		mainLogger.event(
			LOG_LEVEL.MESSAGE,
			"GameLog",
			{ name, color, kind },
			"{}",
			name ? `${name}: ${text}` : text,
		);
	};
	// JSON-friendly actor reference for log payloads.
	const debugActor = (actor) =>
		actor
			? {
					name: actor.getScriptName?.() || actor.creResRef || actor.getName?.() || "unknown",
					id: actor.getGlobalID?.(),
					area: actor.getCurrentArea?.()?.getScriptName?.(),
				}
			: null;
	const actorName = (a) => a?.getName?.() || a?.creResRef || (a?.InParty ? "Party" : "Someone");

	// The engine logs every debug event itself (boot.js logDebugEvent, Actor.js COMBAT
	// lines); the host only projects them into the game log / floats here.
	eng.onDebugEvent = (event) => {
		if (event.type === "attack-roll") {
			const { attacker, target, roll, rollMod, hit, critical } = event;
			const math = `${roll} ${rollMod < 0 ? "−" : "+"} ${Math.abs(rollMod)} = ${roll + rollMod}`;
			const result = hit ? (critical ? "Critical hit" : "Hit") : "Miss";
			logLine(`${result} against ${actorName(target)} · Roll ${math}`, attacker, "combat");
		} else if (event.type === "damage") {
			const { target, hitter, damage: amount } = event;
			if (amount > 0) {
				const from = hitter && hitter !== target ? ` from ${actorName(hitter)}` : "";
				logLine(`Takes ${amount} damage${from}`, target, "combat");
			}
		} else if (event.type === "travel-unavailable") {
			requestDestination?.(event.area);
		}
	};
	// World-travel info goes to the dev-console log (no DOM overlay in the game view).
	const showWorldInfo = (text) => mainLogger.message("WorldMap", "{}", text);

	let bottomPane = null; // the engine-drawn GUIW message pane + action bar (MessageWindow.py)
	let hudCanvas = null;
	// GemRB funnels every DisplayMessage path into the "MsgSys" textarea
	// (DisplayMessage.cpp:133–138). The pane is built after boot, so buffer the
	// loading narration and flush it once the pane exists.
	const messageBuffer = [];
	const colorHex = (color) => color?.packed?.().toString(16).padStart(8, "0").toUpperCase();
	/** Route one game message to the authored pane (or the boot buffer). */
	const gameMessage = (text, actor, presentation) => {
		let markup = text;
		if (!text.includes("[")) {
			// plain engine string: color it like DisplayMessage.DisplayString (199–221)
			const hex = colorHex(presentation?.color);
			markup = hex ? `[p][color=${hex}]${text}[/color][/p]` : `[p]${text}[/p]`;
		}
		if (bottomPane) bottomPane.appendMessage(markup);
		else messageBuffer.push(markup);
	};
	eng.onDisplayString = (text, actor, presentation) => {
		gameMessage(text, actor, presentation);
		const plain = markupToPlainText(text);
		mainLogger.event(
			LOG_LEVEL.MESSAGE,
			"DisplayMessage",
			{ speaker: debugActor(actor), text: plain, presentation: presentation ?? null },
			"{}: {}",
			debugActor(actor)?.name ?? "-",
			plain,
		);
		// Area narration / info-trigger text is a wall of text over the world + a log
		// row, never an NPC dialog replica nor overhead speech attributed to a speaker.
		if (presentation?.area || presentation?.noName) {
			logLine(plain, null, "system");
			showWorldInfo(plain);
			return;
		}
		logLine(plain, actor);
	};

	// Dialogue lines reach the authored pane through the engine itself: DialogHandler
	// appends the newline + DisplayStringName markup into MsgSys (DialogHandler.cpp:
	// 264–269, 420–431). The host only mirrors the line into the debug log.
	const addLine = async (ev) => {
		const text = await prefetchOrEmpty(ev.strRef);
		mainLogger.event(
			LOG_LEVEL.MESSAGE,
			"DialogHandler",
			{ speaker: debugActor(ev.entity), strRef: ev.strRef, reply: Boolean(ev.reply), text },
			"{} {}: {}",
			ev.reply ? "reply" : "line",
			debugActor(ev.entity)?.name ?? "-",
			text,
		);
		logLine(text || `#${ev.strRef}`, ev.entity, "dialog");
	};
	// The dialogue UI is engine-owned now: GUIWORLD opens/closes the continue/end
	// button (GUIWORLD.py), DialogHandler installs the numbered options on MsgSys
	// (DialogHandler.cpp:432–438). The host projects nothing but the debug log.
	eng.onDialogEvent = (ev) => {
		// Engine law owns the pane, options, and continue/end button; the host only
		// mirrors lines/constants into the debug log (rule 5: projection, no truth).
		switch (ev.type) {
			case "line":
				addLine(ev);
				break;
			case "feedback":
				eng.prefetchString(ev.constant).then((t) => {
					if (!t) return;
					logLine(t);
				});
				break;
			default:
				break; // state/options/continue/end/clear/ended — engine-driven UI
		}
	};

	// Interface.cpp:853–884: the campaign menus and EnterGame scripts share the
	// manager that draws the gameplay HUD. The game view attaches at entry.
	const gc = eng.control;
	const preparedHud = prepareHudWindowManager(eng, {
		gameControl: gc,
		deferGameWindow: true,
		getScreenSize: () => ({ w: frameWidth, h: frameHeight }),
	});
	windowManager = preparedHud.manager;
	keyboard.signal.addEventListener("abort", () => preparedHud.manager.dispose(), { once: true });
	// GUICommon.GetWindowPack (GUICommon.py:21–53) is the engine's law: the same pack the GUIScripts
	// ask their facade for is the one this CHU loader opens, so the host computes no policy of its
	// own (it used to pass `isAnyEE: eng.isEE` alone, which asked PST:EE for a GUIW10 it does not
	// ship — no HUD at all; WP28-2, r2118).
	const hudPack = eng.getWindowPack();
	eng.guiHooks.windowPack = () => hudPack; // GUICommon.py:21–71, MessageWindow.py:23

	// Interface::Init (Interface.cpp:1086–1092, Video::SetEventMgr Video.cpp:166–171): the
	// driver gets the one EventMgr before the first frame, so the start menu, campaign menus
	// and chargen read input through SDLVideoDriver::PollEvents/ProcessEvent exactly like the
	// HUD later does (audit-host-input-drivers HIN-1). sdl-input.js turns DOM events into
	// SDL events on @gemrb-js/sdl.
	createSDLInput(video.SDL, canvas, { signal: keyboard.signal });
	// the driver's `core->` seam (SDLVideo.js header)
	video.core = {
		config: eng.config ?? {},
		getGameControl: () => gc,
		// GetMoviePlayer (SDLVideo.cpp:135) — `core->`'s answer is the Interface's live player
		// (Interface.h:358), so the driver's `PlayingMovie()` gate blocks compositing and events
		// while the movie the web factory is playing runs (wave-17 S1-01).
		getMoviePlayer: () => eng.getMoviePlayer?.() ?? null,
		askAndExit: () => eng.askAndExit(),
		setPause: (on) => eng.setPause(on),
		// SDL20Video.cpp:973–978 core->GetMusicLoop().Pause()/Resume()
		pauseMusic: () => getMusicLoop()?.pause(),
		resumeMusic: () => getMusicLoop()?.resume(),
	};
	video.setEventMgr(preparedHud.events);

	// mechanics/runtime/boot-order.md: every entry runs the same pre-game loop (Interface::Main before a
	// game window exists) and reaches play only through HandleFlags' QF_ENTERGAME. Opening a
	// folder runs the Start script the engine armed at Init (Interface.cpp:408). A dev URL
	// param arms the DevStart chain in its place (GemRB's demo/Start.py + SetupGame.py) with
	// a recipe — which party, or which save — so the host never enters a game itself.
	// ?scenario=<id>: build a prepared moment, save it, and reload the page onto that save. The
	// game is then entered by the ordinary load path (debug-saves.js).
	const scenario = params.get("scenario");
	if (scenario) {
		if (!saves) throw new Error(`scenario ${scenario}: ${saveUnavailable}`);
		setStatus(`Preparing ${scenario}…`);
		const slot = await buildDebugSave(eng, saves, scenario);
		const url = new URL(location.href);
		for (const key of ["scenario", "area", "debug", "hero", "campaign"])
			url.searchParams.delete(key);
		url.searchParams.set("save", slot.getPath());
		if (recipeWorldMap(findRecipe(scenario)) === "WORLDM25")
			url.searchParams.set("saveWorldMap", "WORLDM25");
		goTo(url, "replace");
		return;
	}
	const { debugMode, randomHero, pregame } = bootEntry({
		saveSlot,
		params,
		isBG2OrEE: isBG2OrEE(eng),
	});
	// Game.cpp:393–431: START selects the row in STARTARE for this game mode.
	const startRow = eng.cache.peekTable("START")?.getField("NORMAL", "AREA") ?? "START_AREA";
	const startTable = eng.cache.peekTable("STARTARE");
	const startArea = startTable?.getRow(startRow)?.[0];
	if (pregame && !eng.hasStartFlow()) {
		// A game whose own Start is not ported yet (classic iwd/how) would wait on a menu that
		// never opens; refuse by name instead and point at the explicit dev entry.
		const reason = `no ported start flow for game type "${eng.gameType}" — open with ?chargen=0 for the provisional party`;
		mainLogger.event(LOG_LEVEL.ERROR, "Boot", { gameType: eng.gameType }, reason);
		throw new Error(reason);
	}
	if (!pregame) {
		eng.armDevStart(
			devEntryRecipe(eng, {
				saveSlot,
				debugMode,
				randomHero,
				blackPits: params.get("campaign") === "blackpits",
				startArea,
				onSaveQueued: () => {
					setStatus("Loading the saved campaign…");
					markSavedCampaign(eng.guiScriptSvc(), worldMap);
				},
			}),
		);
	}
	setStatus(pregame ? "Main menu" : "Starting the game…");
	setPhase("menu");
	let entry;
	try {
		window.__grbMenu = preparedHud.manager; // debug handle: the windows before there is a game
		entry = await runCharGenScreen(eng, canvas, video, preparedHud, {
			saveConfig: saveGameplayConfig,
			signal: keyboard.signal,
		});
	} catch (error) {
		if (!keyboard.signal.aborted) throw error; // Existing boot failure status and log.
		mainLogger.debug("Boot", "Closed pre-game session failed: {}", error?.message ?? error);
	} finally {
		if (!entry || keyboard.signal.aborted) {
			preparedHud.manager.dispose();
			eng.cache.dispose();
		}
	}
	if (keyboard.signal.aborted) return;
	if (!entry) return startOver("welcome", source, { label, quit: true });
	// LOGOPEN-2: loadCampaignTemplate already opened the EE log. MessageWindow.py:218–225
	// reads that size or the loaded slot's size when the HUD binds below.
	const loadedCampaign = entry.saved;
	let areaName;
	let savedLeader = null;
	if (loadedCampaign) {
		// Interface.cpp:864–876 enters the first selected PC's area (slot 1 as fallback).
		savedLeader = entry.pc;
		areaName = (savedLeader?.AreaName || eng.game.currentArea).toUpperCase();
	} else if (debugMode) {
		// The debug party waits for the chosen area (preview placement after it loads).
		areaName = (params.get("area") || startArea).toUpperCase();
	} else {
		if (!entry.pc) throw new Error("Character generation did not enter the game");
		// CreatePlayer joined with JP_INITPOS (GameData.cpp:100–104, Game.cpp:393–431).
		areaName = entry.pc.AreaName.toUpperCase();
	}
	const campaignLabel = loadedCampaign
		? "Saved campaign"
		: debugMode
			? "Test party"
			: randomHero
				? "New campaign · random hero"
				: pregame
					? "New campaign"
					: "New campaign · provisional fighter (?chargen=0)";
	/** The status line names the place as the world map does; most interiors have no name there. */
	async function showPlace() {
		const caption = eng.getWorldMap(areaName)?.getAreaIndex(areaName).entry?.LocCaptionName;
		const place = caption === undefined ? "" : await prefetchOrEmpty(caption);
		setStatus(placeStatus({ place, area: areaName, label: campaignLabel, debug: debugMode }), {
			title: `${campaignLabel} · ${areaName}`,
		});
	}
	const party = eng.game.pcs;
	setStatus(`Loading ${areaName}…`);

	const vp = gc.viewport;
	gc.setFrameSize(frameWidth, frameHeight);

	// Interface.cpp:868–874: Game.EnterGame runs MessageWindow.OnLoad (bg2
	// Game.py:20–24) before ChangeMap loads the protagonist's area, so the HUD
	// panes and the MsgSys log exist when Game::LoadMap's EndLoadScreen appends
	// its hint (LoadScreen.py:61–64). openHudCanvas reuses these windows below.
	preparedHud.windows = await loadHudWindows(eng, hudPack, preparedHud, {
		onPaneChange: () => hudCanvas?.refresh(),
	}).catch((error) => {
		mainLogger.warning("GUI", "Could not load authored HUD windows: {}", error.message);
		return null;
	});

	// Area floor (ARE -> WED -> TIS) + searchmap through the core pipeline.
	let area = await composeAreaView({
		scheduler: eng.scheduler,
		name: areaName,
		night: !eng.game.isDay(),
		compression: webCompression,
		floor: false, // the engine draws the terrain (TileMap)
		loadTable: (name) => eng.gameData.loadTable(name),
	});
	eng.cache.setSearchmap(areaName, area.searchmap);
	await eng.cache.prefetchArea(areaName);
	let map;
	if (loadedCampaign) {
		if (eng.gameControl.changeMap(savedLeader, true)) map = eng.game.getCurrentArea();
		// Interface.cpp:876 applies saved EE zoom after centering ChangeMap.
		gc.setScalePercent(eng.game.zoomLevel);
	} else {
		map = eng.game.getMap(areaName, true);
		gc.setScalePercent(100, true); // GemRB's default 100% zoom on fresh area loads.
	}
	if (!map) throw new Error(`area ${areaName} not found`);
	preparedHud.activateGameWindow();

	// Zone loader: every ARE in the game key, selectable. Choosing one reloads with
	// ?area=<ref> (the host's existing area override) — a clean re-boot of that zone.
	// The game source survives the reload: ?game= stays in the query; a picked folder
	// is recovered from IndexedDB (see saveHandle/loadHandle below).
	areasEl.value = areaName;
	// Map zoom picker. The options are magnification levels; the engine's law is
	// GameControl::SetScalePercent (GameControl.cpp:2902–2908): the viewport covers
	// scale% of the screen, clamped to 25–160% in 5% steps, so magnification = 100/scale
	// and 50% lands on GemRB's 160% limit. The select mirrors whatever the engine applied
	// (wheel zoom included) and never stands in for the zoom itself.
	const zoomEl = document.getElementById("zoom");
	const zoomOf = (scale) => Math.round(10000 / scale);
	// The scale SetScalePercent lands on for a magnification: clamp 25–160, 5% steps.
	const engineScale = (magnification) =>
		20 + Math.floor((Math.min(Math.max(Math.round(10000 / magnification), 25), 160) - 20) / 5) * 5;
	for (const option of zoomEl.options) {
		const actual = zoomOf(engineScale(Number(option.value)));
		// Say so when GemRB's clamp moves a preset noticeably (50% → 62%).
		if (Math.abs(actual - Number(option.value)) > 5)
			option.textContent = `${option.value}% (${actual}%)`;
	}
	let shownScale = 0;
	const syncZoom = () => {
		const scale = gc.getScalePercent();
		if (scale === shownScale) return;
		shownScale = scale;
		const preset = [...zoomEl.options].find(
			(o) => o.dataset.preset !== "0" && engineScale(Number(o.value)) === scale,
		);
		let custom = zoomEl.querySelector("option[data-preset='0']");
		if (preset) {
			custom?.remove();
			zoomEl.value = preset.value;
			return;
		}
		const applied = zoomOf(scale);
		if (!custom) {
			custom = document.createElement("option");
			custom.dataset.preset = "0";
			zoomEl.prepend(custom);
		}
		custom.value = `custom-${applied}`;
		custom.textContent = `${applied}%`;
		zoomEl.value = custom.value;
	};
	zoomEl.disabled = false;
	zoomEl.onchange = () => {
		const magnification = Number(zoomEl.value);
		if (!Number.isFinite(magnification)) return;
		gc.setScalePercent(Math.round(10000 / magnification), true); // keep the view centre
		shownScale = 0; // a choice past the engine's limit must show what came of it
		canvas.focus();
	};
	const debugButton = document.getElementById("debug-party");
	debugButton.disabled = false;
	debugButton.onclick = () => {
		const url = new URL(location.href);
		url.searchParams.delete("save");
		url.searchParams.set("debug", "1");
		url.searchParams.set("area", areaName);
		goTo(url);
	};
	const campaignButton = document.getElementById("campaign");
	campaignButton.hidden = !debugMode && !loadedCampaign;
	function returnToCampaign() {
		const url = new URL(location.href);
		for (const key of ["debug", "area", "save", "saveWorldMap", "hero"])
			url.searchParams.delete(key);
		goTo(url);
	}
	campaignButton.onclick = returnToCampaign;
	// Creature display names live in the TLK (CRE long/short strrefs); prefetch
	// them so the sync getName seam resolves (combat log, dialog panel, tooltips).
	await Promise.all(
		map.actors.flatMap((a) =>
			[a.creLongStrRef, a.creShortStrRef]
				.filter((s) => typeof s === "number" && s >= 0)
				.map((s) => prefetchOrEmpty(s)),
		),
	);

	// --- Viewport rendering (GemRB GameControl::DrawSelf -> Map::DrawMap(viewport)) ---
	// The engine draws terrain, actors and effects; the host keeps the camera.
	/** The area's size in world pixels: its tile grid (TileMap::GetMapSize). */
	const areaSize = () => ({
		w: (map.tileMap?.XCellCount ?? 0) * 64,
		h: (map.tileMap?.YCellCount ?? 0) * 64,
	});
	// Direct 2d context only exists under the canvas driver (also after a GL-driver
	// fallback) — under a GL driver (SDL, Pixi) the canvas holds the GL context and
	// getContext("2d") is null (perfGpu drain is skipped).
	const ctx = canvas.getContext("2d", { willReadFrequently: true });

	// Initial character location from startare.2da (START_XPOS/START_YPOS); the camera
	// centers on it (GameControl.cpp:425 vpVector = star->Pos - viewport.origin - frame/2).
	const startX = Number.parseInt(startTable?.getRow("START_XPOS")?.[0] ?? "0", 10);
	const startY = Number.parseInt(startTable?.getRow("START_YPOS")?.[0] ?? "0", 10);
	// The STARTARE table is the *game-start* position (AR0602). Entering any other
	// zone, the party appears at that area's entrance (GemRB area transition), not
	// the global start coords — which would land off-map / in a wall elsewhere.
	const isStartArea = areaName === startArea;
	// Non-start zones: enter at the area entrance (Map::resolveEntrance, Map.cpp:284–
	// 330). With no named entrance it falls back to a map edge by direction rather
	// than the center, so the party never spawns mid-map (e.g. AR0603 has 0 entrances).
	// Non-start zones follow GemRB's arrival (Map::MoveToNewArea, Map.cpp:258–354, ported as
	// Map.resolveEntrance): the named entrance (offset ±32 px by facing), else a map edge from the
	// travel direction flags. The debug preview has no exit context, so it uses ADIRF_CENTER
	// ("not in the original engine", Map.h:109); every member then SetPosition(jump) onto the
	// same point and AdjustPosition spirals each to the nearest free passable cell.
	const arrival = !isStartArea
		? map.resolveEntrance(map.entrances?.[0]?.name ?? "", ADIRF.CENTER)
		: null;
	const entrancePos = arrival?.pos ?? null;
	const startPos = isStartArea
		? { x: startX || areaSize().w / 2, y: startY || areaSize().h / 2 }
		: entrancePos;
	// The camera is the engine's GameControl viewport (draw-move milestone 5): the ported
	// MoveViewportTo clamps it, key/edge/middle-drag scrolling and the wheel zoom
	// (GetScalePercent) move it. `view` is a read-mostly projection for the drawing code.
	const view = {
		get x() {
			return vp.x;
		},
		get y() {
			return vp.y;
		},
		get zoom() {
			return 100 / gc.getScalePercent();
		},
	};
	// Fog of war (FogRenderer.cpp:46–108) is the engine's, end to end: `Map.updateFog` keeps the
	// explored/visible masks each tick, and `FogRenderer.draw` emits the cell fills and the
	// fogowar BAM borders with their per-direction mirrors (FogRenderer.cpp:186–189,389–393),
	// called from `Map.drawMap` after the entities (Map.cpp:1159–1170).
	// This host keeps NO fog layer and caches nothing; the only fog fact it owns is the
	// missing-FOGOWAR report below (rule 12), so a hard-cell fallback is never silent.
	//
	// The engine's Video over the viewport canvas (the SDL driver, @gemrb-js/platform-web/sdl-video).
	const gameVideo = video; // one engine Video for the whole screen (SDLVideo.cpp:368–482)
	window.__grbVideo = gameVideo; // debug handle
	// No display push: upstream keeps the display as the render target and SwapBuffers
	// composites only the pushed buffers onto it (SDL20Video.cpp:293–313).
	setVideoDriver(gameVideo); // Interface.cpp:1086 — the engine-wide VideoDriver
	// Interface.cpp:404–405 — boot builds the fog renderer over this same driver; the host
	// only reports a missing FOGOWAR BAM.
	const fogRenderer = getFogRenderer();
	if (!fogRenderer?.fogSprites?.length)
		warnMissing("fog BAM FOGOWAR — not in install, hard-cell fog fallback");
	// MoveViewportTo(p, center) (GameControl.cpp:1727–1795) clamps to the map.
	const centerOn = (p) => gc.moveViewportTo(new Point(Math.trunc(p.x), Math.trunc(p.y)), true);
	const clampView = () =>
		centerOn({ x: vp.x + Math.trunc(vp.w / 2), y: vp.y + Math.trunc(vp.h / 2) });
	if (debugMode) {
		party.forEach((pc, i) => {
			map.addActor(pc, true);
			// Actor::SetPosition(point, jump=true) (Actor.cpp:5139–5156): clear own searchmap
			// block, AdjustPosition to the nearest free passable cell, then MoveTo. (`setPos` is
			// the raw setter and ignores `jump` — it dropped members inside walls.)
			standApart(pc, startPos, i);
		});
	}
	if (!loadedCampaign) {
		const cameraActor = party.find((actor) => actor.getCurrentArea() === map);
		if (cameraActor) centerOn(cameraActor.Pos);
	}

	// Interactive area objects project the engine's door and container state.
	const interactives = [];
	const rebuildInteractives = () => {
		interactives.length = 0;
		(area.entities.doors ?? []).forEach((d, i) => {
			const door = map.tileMap.getDoors()[i];
			if (door)
				interactives.push({
					kind: "door",
					idx: i,
					d,
					door,
					name: d.shortName || d.longName || `Door${i}`,
				});
		});
		for (const [i, c] of (area.entities.containers ?? []).entries()) {
			const container = map.tileMap.getContainers()[i];
			if (container)
				interactives.push({ kind: "container", e: c, container, name: c.name || "Container" });
		}
		for (const p of area.entities.infoPoints ?? []) {
			const info = map.tileMap.getInfoPoint(p.name.replace(/\s/g, ""));
			if (info) interactives.push({ kind: "info", e: p, info, name: p.name || "Info point" });
		}
	};
	rebuildInteractives();
	const shapeOf = (o) => {
		if (o.kind === "door") {
			const open = o.door.isOpen();
			return {
				poly: open ? o.d.openPolygon : o.d.closedPolygon,
				bbox: open ? o.d.openedBBox : o.d.closedBBox,
			};
		}
		return { poly: o.e.polygon, bbox: o.e.bbox };
	};
	const highlightEl = document.getElementById("highlight");
	// The toolbar switch is the same engine toggle the authored HUD's magnifier
	// button flips (GameControl.toggleRevealDetails); the checkbox follows it back.
	highlightEl?.addEventListener(
		"change",
		() => {
			if (highlightEl.checked !== gc.revealDetails) gc.toggleRevealDetails();
		},
		{ signal: keyboard.signal },
	);

	// Container loot is shown by the engine-drawn container window (Container.py's
	// OpenContainerWindow on the canvas window stack); the host only tracks lootOpen
	// for take-item legality. No DOM overlay in the game view (owner directive).
	let lootOpen = null;
	const closeLoot = () => {
		if (!lootOpen) return;
		lootOpen = null;
		eng.closeContainer();
	};
	eng.onContainerClose = () => {
		lootOpen = null;
	};
	eng.onContainerOpen = (actor, container) => {
		registerPiles(); // Quick Loot can create the destination heap during this tick.
		// Rule 11: when the authored pack carries it, Container.py's OpenContainerWindow
		// (run by the engine's GUI-behaviour loop on DF_IN_CONTAINER,
		// Interface.cpp:1957–1971) draws GUIW window 8 on the canvas window stack, so
		// the DOM LootWin stays shut. Log which loot path ran (rule 12).
		if (hudCanvas?.hasContainerWindow?.()) {
			mainLogger.debug(
				"GUI",
				"loot: authored Container window 8 (Container.py) for {}",
				container.getScriptName?.() ?? container,
			);
			return;
		}
		const obj = interactives.find((entry) => entry.container === container);
		if (!obj) {
			mainLogger.warning(
				"GUI",
				"Container has no visible loot view: {}",
				container.getScriptName(),
			);
			return;
		}
		// No DOM loot overlay (owner directive): the authored container window did not
		// open, so just track the open container for take legality and log it (rule 12).
		mainLogger.debug("GUI", "loot: no container window for {}; tracking only", obj.name);
		lootOpen = { obj, actor };
	};

	// Ground piles (Map.GetPile): dying creatures drop loot into heap containers
	// created at runtime. Register each new pile as a clickable interactive and
	// loot it through the engine Container inventory (real CREItem instances).
	let pileSeen = new WeakSet(interactives.filter((o) => o.container).map((o) => o.container));
	const pileItems = (c) =>
		c.inventory.Slots.map((it, slot) =>
			it ? { resref: it.ItemResRef, usages: it.Usages, slot } : null,
		).filter(Boolean);
	const registerPiles = () => {
		for (const c of map.tileMap?.getContainers?.() ?? []) {
			if (c.containerType !== 4 /* IE_CONTAINER_PILE */ || pileSeen.has(c)) continue;
			pileSeen.add(c);
			const p = c.Pos ?? { x: 0, y: 0 };
			interactives.push({
				kind: "pile",
				container: c,
				name: "Ground pile",
				e: { bbox: { x: p.x - 16, y: p.y - 16, w: 32, h: 32 } },
			});
		}
		// prune emptied heaps so they stop intercepting clicks (click-to-move)
		for (let i = interactives.length - 1; i >= 0; i--) {
			const o = interactives[i];
			if (o.kind === "pile" && o.container.inventory.getSlotCount() === 0)
				interactives.splice(i, 1);
		}
	};
	const takeItem = (o, idx) => {
		const target = lootOpen?.actor;
		if (lootOpen?.obj !== o || !eng.canAccessContainer(target, o.container)) return false;
		const entry = o.items[idx];
		if (!entry) return false;
		const item = o.container.inventory.removeItem(entry.slot, 0); // whole stack
		const result = item && target?.inventory?.addSlotItem(item, SLOT_ONLYINVENTORY);
		if (item && result !== ASI.SUCCESS) o.container.addItem(item);
		o.items = pileItems(o.container);
		setStatus(
			result === ASI.SUCCESS
				? `${target?.scriptName ?? "party"} took ${entry.resref}`
				: "Inventory full",
		);
		return result === ASI.SUCCESS;
	};

	const selected = eng.game.selected;
	const setSelection = (actors) => {
		eng.game.selectActor(null, false);
		for (const a of actors) if (eng.game.pcs.includes(a)) eng.game.selectActor(a, true);
	};
	if (!loadedCampaign) setSelection(party); // saved selection is already restored by GAM

	// One viewport frame: `gc.drawSelf` fills worldBuf (outlines → map → rect → text); the host blits it once.
	// GUICommonWindows.CreateTopWinLoader: authored top windows pause the game while open.
	// GUICommonWindows.CreateTopWinLoader: authored top windows pause the game while
	// open. The HUD canvas is the ONLY top-window path (rule 13 — the second
	// renderGuiWindow harness and its DOM fallbacks are deleted with r1080).
	const hudTopPage = () => hudCanvas?.getTopPage?.() ?? null;
	const hudTopOpen = () => Boolean(hudCanvas?.hasTopWindow?.());
	const hudModal = () => Boolean(hudCanvas?.hasModal?.());
	const warnNoHud = (what) =>
		mainLogger.warning("GUI", "Open{}: the HUD canvas is not mounted", what);
	// GameControl.cpp:1116–1124: held scroll keys are released when the GUI takes focus.
	const releaseScrollKeys = () => {
		gc.scrollKeysDown = 0;
		gc.scrollKeysActive = 0;
		gc.applyKeyScrolling();
	};
	const syncGameWindowInput = () => {
		hudCanvas?.setGameWindowDisabled(hudTopOpen() || hudModal());
		if (hudTopOpen()) releaseScrollKeys(); // GameControl.cpp:1116–1124 GUI focus law
		stage.classList.toggle("chu-top-window-open", hudTopOpen());
	};

	/** GUISTORE.py:166–260 on the HUD canvas: the engine store pane is the only
	 * store path (rule 13 — the DOM barter stand-in is deleted with r1079). */
	const openEngineStore = (ref, actor = null) => {
		if (!hudCanvas) {
			mainLogger.warning(
				"GUI",
				"OpenStoreWindow: the HUD canvas is not mounted for store '{}'",
				ref,
			);
			return;
		}
		// GUISTORE.py reads the inventory state off the WIN_INV view itself, so the
		// projection passes the store and the actor — nothing more (no host flag).
		void hudCanvas.openStore(ref, actor);
	};
	eng.onStoreOpen = (ref) => openEngineStore(ref); // StartStore / EF_OPENSTORE
	eng.onStoreClose = () => {
		// Engine-side CloseStoreWindow: the HUD top window owns the panes.
		hudCanvas?.closeTop();
	};
	const isWorldInputBlocked = () => hudTopOpen() || hudModal();

	// r1019: OptionsWin + PortraitWin are engine-drawn on the game canvas
	// through one WindowManager + EventMgr (openHudCanvas); the bottom panel
	// (12 + modal 3, MessageWindow.py:25–47) stays the DOM mirror until its round.
	const menuActions = {
		game() {
			hudCanvas?.closeTop();
			canvas.focus({ preventScroll: true });
		},
		inventory: () => hudCanvas?.toggleInventory() ?? warnNoHud("InventoryWindow"),
		record: () => hudCanvas?.toggleRecords() ?? warnNoHud("RecordsWindow"),
		options: () => hudCanvas?.toggleOptions() ?? warnNoHud("OptionsWindow"),
		journal: () => hudCanvas?.toggleJournal() ?? warnNoHud("JournalWindow"),
		map: () => hudCanvas?.toggleMap() ?? warnNoHud("MapWindow"),
		wizard: () => hudCanvas?.toggleSpellbook() ?? warnNoHud("SpellbookWindow"),
		priest: () => hudCanvas?.togglePriestSpellbook() ?? warnNoHud("PriestSpellbookWindow"),
		// The unforced Interface::TogglePause every upstream pause control uses (space,
		// controller START, Clock.py:20 GamePause(2, 0)) — refused in cutscenes (PAU-4).
		pause: () => eng.togglePause(),
		rest() {
			hudCanvas?.closeTop();
			void eng.restParty();
		},
	};
	const canUseHUD = () => eng.canIssuePlayerCommand() && !hudModal();
	const invokeMenuAction = (action) => {
		if (!canUseHUD()) {
			mainLogger.event(
				LOG_LEVEL.MESSAGE,
				"GUI",
				{ action },
				"Menu action unavailable in the current state",
			);
			return;
		}
		if (!menuActions[action]) {
			// The keymap row resolved (keymap.2da) but the host has no window for it yet.
			mainLogger.event(LOG_LEVEL.WARNING, "GUI", { action }, "Menu action has no host window yet");
			return;
		}
		menuActions[action]?.();
		syncGameWindowInput();
	};
	const usePortrait = (pc, toggle) => {
		if (!pc || !canUseHUD()) {
			mainLogger.event(
				LOG_LEVEL.MESSAGE,
				"GUI",
				{ pc: pc?.InParty },
				"Party portrait unavailable in the current state",
			);
			return;
		}
		if (hudModal()) return;
		{
			const page = hudTopPage();
			if (page === "inventory" || page === "records") {
				// InventoryCommon.py:161–171 give-drop first, selection otherwise.
				if (!hudCanvas?.giveItem?.(pc)) hudCanvas?.selectPC?.(pc);
				syncGameWindowInput?.();
				return;
			}
		}
		if (hudCanvas?.hasTopWindow()) {
			eng.game.selectPCSingle(pc.InParty);
			return;
		}
		if (gc.getTargetMode() !== TargetMode.None) gc.performActionOn(pc);
		else if (toggle) eng.game.selectActor(pc, !selected.includes(pc));
		else gc.selectActor(pc.InParty);
	};
	const hud = {
		actions: new Set(Object.keys(menuActions)),
		invoke: invokeMenuAction,
		getTarget: () => gc.overMe,
		pick: usePortrait,
		openInventory(pc) {
			if (!pc || !canUseHUD()) return;
			if (hudTopPage() === "inventory") {
				hudCanvas?.selectPC(pc);
				return;
			}
			eng.game.selectActor(pc, true, 1 /* SELECT_REPLACE */);
			menuActions.inventory?.();
			syncGameWindowInput();
		},
		selectAll() {
			if (!isWorldInputBlocked() && canUseHUD()) eng.game.selectActor(null, true);
		},
		// GUICommonWindows.CloseTopWindow (GUICommonWindows.py:130–135): the focused
		// top window closes; the G keymap row and the Escape path share it.
		closeTop() {
			if (hudCanvas?.hasTopWindow()) {
				hudCanvas.closeTop();
				syncGameWindowInput();
				return;
			}
			mainLogger.event(LOG_LEVEL.DEBUG, "GUI", {}, "CloseTopWindow: no top window is open");
		},
	};
	eng.guiHooks.updateActionBar = () => bottomPane?.refresh();
	saveButton.disabled = !saves;
	saveButton.title = saves ? "Save into browser storage" : saveUnavailable;
	let manualSavePending = false;
	// One save entry point at a time. Interface::SaveGame is not re-entrant: a second writer
	// would swap the save draft out from under the running one, so the HUD save, the
	// quicksave and the Debug drawer's export all pass through this gate.
	const withSaveGate = async (task) => {
		if (manualSavePending || saveButton.onclick !== openSaveScreen) {
			mainLogger.event(
				LOG_LEVEL.WARNING,
				"SaveGame",
				{ manualSavePending, attached: saveButton.onclick === openSaveScreen },
				"Save request ignored: {}",
				manualSavePending ? "another save is in progress" : "this game is no longer active",
			);
			return null;
		}
		saveButton.disabled = true;
		loadButton.disabled = true;
		manualSavePending = true;
		try {
			return await task();
		} finally {
			manualSavePending = false;
			if (saveButton.onclick === openSaveScreen) {
				saveButton.disabled = false;
				loadButton.disabled = false;
			}
		}
	};
	const saveOperation = async (write, success, failure, saved = null) => {
		try {
			const result = await withSaveGate(() => saves.commitNow(write));
			if (result === null) return false;
			mainLogger.event(
				result === GEM_OK ? LOG_LEVEL.MESSAGE : LOG_LEVEL.WARNING,
				"SaveGame",
				{ result },
				"{}",
				result === GEM_OK ? success : `${failure} (engine result ${result})`,
			);
			if (saveButton.onclick === openSaveScreen) {
				if (result === GEM_OK) {
					setStatus(success);
					saved?.();
				} else showRefusal(explainSaveRefusal(result, failure));
			}
			return result === GEM_OK;
		} catch (error) {
			mainLogger.event(
				LOG_LEVEL.ERROR,
				"SaveGame",
				{ stack: error?.stack },
				"{}: {}",
				failure,
				error?.message,
			);
			if (saveButton.onclick === openSaveScreen) setStatus(`${failure} (${error.message})`);
			return false;
		}
	};
	// The HUD mount reuses the pack and panes MessageWindow.OnLoad loaded before
	// the first map load (see loadHudWindows above).
	void (async () => {
		const pack = hudPack;
		hudCanvas = await openHudCanvas(
			eng,
			pack,
			{
				hud,
				saves,
				saveOperation,
				// GameControl (GameControl.cpp:121–123) registers its MouseMove/KeyDown
				// event taps on the HUD's EventMgr; the host feeds the rest of its
				// handlers only when the window manager reports an event unconsumed.
				gameControl: gc,
				// WindowManager::ScreenSize() (WindowManager.h:141) anchors
				// Window::SetPosition (Window.cpp:262–280).
				getScreenSize: () => ({ w: frameWidth, h: frameHeight }),
				// MessageWindow.py:25–47 — the authored bottom pane (12) and action bar
				// (3) are part of the same window stack; NOT_DLG gates the bar.
				bottom: {
					canUseActions: () => eng.canIssuePlayerCommand() && !isWorldInputBlocked(),
					onPaneChange: () => hudCanvas?.refresh(),
				},
				// GUIOPT.py:32–75's Load/Save/Quit buttons are the engine's own now
				// (r1659 W10-GUISB-4); only the slot-level load and the config save stay
				// host seams, because they write browser storage. There is no campaign-exit
				// seam: returning to Start is the engine's QuitGame + SetNextScript pair
				// (GUICommonWindows.returnToStart, r2086/FA-47).
				onLoadGame: loadFromSlot,
				saveConfig: saveGameplayConfig,
				// GUIREC.py:46: the level-up refresh; the .chr export now runs through
				// Interface::WriteCharacter (boot writeCharacterFile seam).
				onLevelUp: (pc) => void eng.levelUp(pc).then(() => hudCanvas?.refresh()),
			},
			preparedHud,
		);
		if (!hudCanvas) {
			mainLogger.warning("GUI", `Could not load authored HUD windows from ${pack}`);
			return;
		}
		stage.classList.add("has-chu-hud");
		// a browser without idle callbacks (Safari) loads all this when it is needed
		const idle = window.requestIdleCallback?.bind(window) ?? (() => {});
		const later = (callback, ms) => setTimeout(callback, ms);
		const readChu = (ref) => {
			const bytes = eng.scheduler.getBytesSync(ref, SClassID.IE_CHU_CLASS_ID);
			return bytes ? parseChu(bytes, ref) : null;
		};
		const stopWindows = warmWindows({
			readChu,
			loadBackground: eng.cache.peekMosSprite,
			loadButton: eng.cache.peekBamFactory,
			partyArt: () => {
				const { gameData } = eng;
				const slots = eng.game.slotTable.slots.map(({ resref }) => resref);
				const art = artOfParty(slots, eng.game.pcs, (ref) => {
					const item = gameData.getItem(ref, true);
					if (item) gameData.freeItem(item, ref);
					return item?.ItemIcon;
				});
				if (eng.isEE) art.backgrounds.push("INVSTATS"); // StatDetails.js puts it over the window
				return art;
			},
			idle,
			later,
			log: (text) => mainLogger.warning("GUI", "Window art not ready ahead: {}", text),
		});
		const others = (actor) => !actor.InParty;
		const loadMove = (ref) => eng.gameData.getFactoryResource(ref, SClassID.IE_BAM_CLASS_ID, true);
		const files = createFightFiles({
			gameData: eng.gameData,
			projectile: (index) => eng.projectileServer.getProjectileByIndex(index),
			read: (ref, type) => eng.scheduler.getBytesSync(ref, type),
		});
		const talkArt = {
			backgrounds: talkBackgroundNames(hudPack, eng.isEE),
			window: () => artOfWindow(readChu(hudPack), 9).buttons, // GUIWORLD.js, continueWindow
			has: (ref, type) => eng.gameData.exists(ref, type, true),
			read: (ref, type) => eng.scheduler.getBytesSync(ref, type),
			loadBackground: eng.cache.peekMosSprite,
			loadButton: eng.cache.peekBamFactory,
		};
		const fights = warmFights({
			plans: [
				() => talkFiles({ people: othersNear(eng.game.pcs, here()), ...talkArt }),
				() => movesOf(fighters(), loadMove, FIRST_MOVES),
				() => fighters().flatMap(files.blows),
				() => fighters().flatMap(files.steps),
				// the others cast by themselves; what the party casts waits for a click
				() => fighters().filter(others).flatMap(files.spells),
				() => movesOf(fighters(), loadMove, NEXT_MOVES),
				() => eng.game.pcs.flatMap(files.spells),
				() => movesOf(fighters(), loadMove, LAST_MOVES),
			],
			willNeed: (ref, type) => eng.scheduler.willNeed(ref, type),
			area: () => eng.game.getCurrentArea(),
			idle,
			later,
			log: (text) => mainLogger.warning("FightWarmup", "Not ready ahead: {}", text),
		});
		stopWarmup = () => {
			stopWindows();
			fights.stop();
		};
		// a place without enemies is read in idle moments alone
		readyFight = async () => {
			if (enemiesNear()) await fights.hurry(READY_FIGHT_MS);
		};
		window.__grbHud = hudCanvas; // debug handle
		window.__grbGameVideo = gameVideo; // debug handle: the video the draw loop composites
		if (hudCanvas.msgWin) {
			bottomPane = hudCanvas;
			for (const markup of messageBuffer) hudCanvas.appendMessage(markup);
			messageBuffer.length = 0;
			// The authored message pane is the game log now; close the interim drawer.
		} else {
			mainLogger.warning("GUI", `Could not load authored bottom panel from ${pack}`);
		}
		await readyFight();
	})()
		.catch((error) => mainLogger.warning("GUI", "Could not open authored HUD: {}", error.message))
		.finally(() => {
			opening = false;
		});
	// WindowManager::GetScreenshotPreview (WindowManager.cpp:757–762) captures the
	// game window alone at one fifth the original dimensions — through the driver
	// seam (SDL20Video.cpp:732–754), not a raw canvas read.
	const screenshotPreview = () => {
		const { width, height } = canvas;
		if (width < 5 || height < 5) throw new Error("The game viewport is too small");
		const shot = gameVideo.getScreenshot(new Region(0, 0, width, height));
		if (!shot) throw new Error("GetScreenshot is unavailable on this video driver");
		return gameVideo.spriteScaleDown(shot, 5);
	};
	const openSaveScreen = () => {
		canvas.focus(); // Space and Enter are the game's again, not this button's
		if (pendingLoads.size || swapping) {
			setStatus("Wait for the area to finish loading");
			return;
		}
		if (!hudCanvas) {
			warnNoHud("SaveWindow");
			setStatus("Could not open the save screen");
			return;
		}
		// The game's own menus are closed while it talks or fights, this button is not. Ask before
		// a name is typed for nothing, and before a window opens over a running conversation.
		const refused = eng.canSave();
		if (refused) return showRefusal(explainSaveRefusal(refused));
		hudCanvas.openSaveWindow();
	};
	if (saves) {
		saveButton.onclick = openSaveScreen;
		eng.onSaveRequested = (write, kind) => {
			if (saveButton.onclick !== openSaveScreen) return;
			if (kind === "quicksave") {
				void saveOperation(
					() => write(screenshotPreview(), { displaySuccess: false }),
					"Quick-Save stored in browser storage",
					"The game could not be quicksaved",
					() => eng.reportSaved(true),
				);
				return;
			}
			saves
				.commitNow(() => write(screenshotPreview(), { displaySuccess: false }))
				.then((result) => {
					mainLogger.event(
						result === GEM_OK ? LOG_LEVEL.MESSAGE : LOG_LEVEL.WARNING,
						"SaveGame",
						{ result, kind },
						"Autosave ({}) finished with {}",
						kind,
						result,
					);
					if (result === GEM_OK && saveButton.onclick === openSaveScreen)
						setStatus("Autosaved in browser storage");
				})
				.catch((error) => {
					mainLogger.event(
						LOG_LEVEL.ERROR,
						"SaveGame",
						{ stack: error?.stack, kind },
						"Autosave failed: {}",
						error?.message,
					);
					if (saveButton.onclick === openSaveScreen) setStatus(`Autosave failed: ${error.message}`);
				});
		};
	}
	loadButton.disabled = false;
	/** LoadGamePress's host half (GUILOAD.py:135–150): reload the page bound to the
	 * chosen slot — the browser boundary for Interface::LoadGame. */
	async function loadFromSlot(slot) {
		mainLogger.message("SaveGame", "Loading '{}' from {}", slot.getName(), slot.getPath());
		await saves?.whenIdle();
		const url = new URL(location.href);
		for (const key of ["area", "debug", "game", "imported"]) url.searchParams.delete(key);
		for (const [key, value] of Object.entries(source)) url.searchParams.set(key, value);
		url.searchParams.set("save", slot.getPath());
		if (getWorldMapNames()[0]?.toUpperCase() === "WORLDM25")
			url.searchParams.set("saveWorldMap", "WORLDM25");
		else url.searchParams.delete("saveWorldMap");
		goTo(url);
		await new Promise(() => {}); // this page is over: nobody hears that the load is done
	}
	// "Load" in the game's own Options and after a death, too: a game loaded into this engine would stand
	// beside what the page still has of the old one (ONEENGINE-1).
	eng.guiHooks.loadGame = loadFromSlot;
	loadButton.onclick = () => {
		canvas.focus();
		hudCanvas?.openLoadWindow() ?? warnNoHud("LoadWindow");
	};
	// Debug drawer › Save file: get the running game's state off the machine, and bring one
	// back (port addition — host tooling, no GemRB counterpart; decisions.md 2026-12-15).
	// The export runs the engine's own save writer (SaveGameIterator.cpp:387–450) at whatever
	// moment the game is in and writes the slot it produced to one ZIP instead of browser
	// storage; the import installs a picked ZIP into save storage and loads it through
	// loadFromSlot, so nothing bypasses Interface::LoadGame.
	const debugTransfer = createDebugSaveTransfer({
		eng,
		saves,
		runSave: withSaveGate,
		screenshotPreview,
		loadFromSlot,
		setStatus,
		log: mainLogger,
	});
	const exportSaveButton = document.getElementById("debug-export-save");
	const importSaveButton = document.getElementById("debug-import-save");
	if (exportSaveButton && importSaveButton) {
		exportSaveButton.disabled = false;
		importSaveButton.disabled = false;
		exportSaveButton.onclick = () => void debugTransfer.exportSave();
		importSaveButton.onclick = () => void debugTransfer.importSave();
		if (!saves) {
			for (const button of [exportSaveButton, importSaveButton]) button.title = saveUnavailable;
		}
	} else {
		mainLogger.warning("SaveGame", "Debug drawer has no save-file buttons to bind");
	}
	bindDebugSaves({ eng, saves, saveUnavailable, setStatus, runSave: withSaveGate });
	const highlightCreaturesEl = document.getElementById("highlight-creatures");
	// --- World drawing: the engine's GameControl::DrawSelf → Map::DrawMap (decisions.md
	// 2026-11-19, draw-move milestone 2). The engine draws the world 1:1 into a driver buffer
	// the size of the visible world rect, at its own `getScalePercent` zoom; the host scales that
	// buffer onto the canvas and composites the CHU windows over it — it adds no text.
	let worldBuf = null;
	// Screen-sized scene buffer pushed below the GUI buffers, so SwapBuffers
	// composites world → windows → HUD in upstream order (Interface.cpp:1061–1066,
	// SDL20Video.cpp:293–313). Upstream the world draws inside gameWin; here the engine draws
	// into `worldBuf` and the host presents it as the bottom layer at the engine's zoom.
	let sceneBuf = null;
	// Per-stage frame timings (EMA, ms) for the fps overlay: map draw / present / post (`lbl` is vestigial).
	const pt = { upd: 0, floor: 0, ent: 0, post: 0, lbl: 0, gpu: 0 };
	const ema = (k, v) => {
		pt[k] += (Math.min(v, 50) - pt[k]) * 0.1; // clamp startup/GC stalls so one outlier doesn't linger
	};
	// The engine draws its own cursor: WindowManager::DrawMouse calls DrawCursor
	// (WindowManager.cpp:492–495, 499–527) into the HUD buffer that drawWindows composites
	// onto this canvas, so the host paints no arrow of its own (rule 13).
	let timing = null;
	let frameStart = null;
	let ended = null; // how the game ended, once it has
	const drawWorld = () => {
		const _t0 = performance.now();
		// GameControl::WillDraw (GameControl.cpp:406–463): cursor, scrolling, rect highlight.
		if (!ended && eng.game.getCurrentArea() === map) gc.willDraw();
		const sw = frameWidth / view.zoom;
		const sh = frameHeight / view.zoom;
		const vx = Math.floor(view.x);
		const vy = Math.floor(view.y);
		const vw = Math.ceil(sw) + 1;
		const vh = Math.ceil(sh) + 1;
		// A zero-sized stage (hidden/collapsed pane, mid-resize) has nothing to draw.
		if (vw <= 1 || vh <= 1) {
			return;
		}
		if (!worldBuf || worldBuf.size().w !== vw || worldBuf.size().h !== vh) {
			if (worldBuf) gameVideo.destroyBuffer(worldBuf);
			worldBuf = gameVideo.createBuffer(new Region(0, 0, vw, vh), BufferFormat.DISPLAY);
		}
		if (!sceneBuf || sceneBuf.size().w !== frameWidth || sceneBuf.size().h !== frameHeight) {
			if (sceneBuf) gameVideo.destroyBuffer(sceneBuf);
			sceneBuf = gameVideo.createBuffer(
				new Region(0, 0, frameWidth, frameHeight),
				BufferFormat.DISPLAY,
			);
		}
		if (!worldBuf || !sceneBuf) {
			mainLogger.once(
				"world-buffers",
				LOG_LEVEL.ERROR,
				"Video",
				"Unable to allocate world or scene buffer",
			);
			return;
		}
		// Video.cpp:99–114 retains the presentation base when the scratch target is popped.
		gameVideo.pushDrawingBuffer(sceneBuf);
		gameVideo.pushDrawingBuffer(worldBuf);
		// The world raster starts black (SDL_RenderFillRect on the game viewport).
		gameVideo.drawRect(new Region(0, 0, vw, vh), BLACK, true);
		gameVideo.setScreenClip(new Region(0, 0, vw, vh));
		// GameControl::DrawSelf (GameControl.cpp:577–592): outline passes, then the map.
		// "Highlight objects" is GemRB's Alt key: DEBUG_SHOW_CONTAINERS | DEBUG_SHOW_DOORS.
		// Selectable::SetOver is the engine's (OnMouseOver's last actor, WillDraw's selection
		// rect); "Highlight creatures" marks every living creature as if hovered (host
		// convenience).
		// GameControl::viewport (GameControl.cpp:101) — the engine's draw viewport.
		// The camera RECT is the host's projection; the zoom is the engine's `getScalePercent`.
		// Sync the engine viewport to the rect being rastered, then DrawSelf reads it (:592, :170).
		gc.viewport.x = vx;
		gc.viewport.y = vy;
		gc.viewport.w = vw;
		gc.viewport.h = vh;
		const hoveredActor = gc.getLastActor();
		const hlAll = highlightCreaturesEl?.checked;
		for (const a of map.actors) {
			a.Over =
				a === hoveredActor ||
				gc.highlighted.includes(a) ||
				Boolean(hlAll && !(a.getStat(IE.IE_STATE_ID) & IE.STATE_DEAD));
		}
		// The reveal-details state is the ENGINE's (BG2:EE sidebar magnifier /
		// Tab / ALT — GameControl.mapDebugFlags()); this checkbox only mirrors it
		// (rule 13: the host projects, it never owns the law). `gc` is the real
		// GameControl instance (eng.control); eng.gameControl is the boot facade.
		if (highlightEl) highlightEl.checked = gc.revealDetails;
		// GameControl::DrawSelf (GameControl.cpp:577–623) is the engine's whole control
		// layer: the outline passes, the fog-updating map, the tracking arrows, the
		// lastActor marker, the selection rect and the on-screen text countdown. The host
		// used to re-implement all of that here and never call the method, so the arrows and
		// the DisplayText countdown were absent while the engine's copy was dead code
		// (r1702 P0-2, rule 13: port the mechanism → make it the visible path → delete the
		// host copy). The only host addition left is the `?nofog` debug toggle, which rides
		// the engine's own flag query rather than drawing anything.
		const engineDebugFlags = gc.mapDebugFlags.bind(gc);
		if (params.get("nofog")) {
			gc.mapDebugFlags = () =>
				engineDebugFlags() | MapDebugFlags.SHOW_FOG_UNEXPLORED | MapDebugFlags.SHOW_FOG_INVISIBLE;
		}
		const worldScreen = new Region(0, 0, vw, vh);
		try {
			if (!ended) gc.drawSelf(gameVideo, worldScreen, worldScreen);
		} finally {
			if (params.get("nofog")) gc.mapDebugFlags = engineDebugFlags;
		}
		gameVideo.setScreenClip(null);
		gameVideo.popDrawingBuffer();
		const _t1 = performance.now();
		// SDL20Video.cpp:443–452 scales the world raster into the presentation target.
		gameVideo.drawRect(new Region(0, 0, frameWidth, frameHeight), BLACK, true);
		gameVideo.blitVideoBufferScaled(
			worldBuf,
			new Region(0, 0, vw, vh),
			new Region(
				(vx - view.x) * view.zoom,
				(vy - view.y) * view.zoom,
				vw * view.zoom,
				vh * view.zoom,
			),
		);
		const _t3 = performance.now();
		// Overhead text is drawn by the engine inside drawMap (Map.cpp:1173 →
		// DrawOverheadText :1183–1201 → OverHeadMsg::Draw, OverHeadText.cpp:131–197);
		// the DOM label stand-in is retired (rule 13).
		ema("floor", _t1 - _t0);
		ema("ent", _t3 - _t1);
		// No host dim here: the only darkening upstream draws over the world is the modal
		// window's shadow, painted by WindowManager::DrawWindows (WindowManager.cpp:694–705,
		// WindowManager.js:420). The host's own "#0008" rect doubled it under modals and
		// dimmed the world under non-modal windows upstream leaves bright (UE-PI-2, rule 13).
		// The selection rectangle is drawn by DrawSelf above (GameControl.cpp:597–600) in
		// world space, so the host's zoomed copy is gone with the rest of the stand-in.
		// Push the world layer, let the ported WindowManager push every GUI window
		// (each into its persistent back buffer) plus the HUD buffer, then composite
		// the whole stack in push order — scene, windows, HUD — over a cleared
		// screen (SDL20Video.cpp:293–313). The GUI is never scaled: canvas px ==
		// authored CHU coords (Window::WillDraw sets each buffer's frame origin).
		if (hudCanvas) {
			syncGameWindowInput();
			// No colour-cycle step here: the engine tick advances globalColorCycle with
			// Main's own clock sample (Interface.cpp:1052,1058); a second writer on
			// Date.now() stepped it on a suspended clock (wave-15 W15-14).
			hudCanvas.manager.drawWindows(gameVideo);
		}
		gameVideo.swapBuffers();
		const postStart = timing ? performance.now() : 0;
		// Host post-processing runs over the presented frame (after SwapBuffers); the
		// engine is unaware of it. No-op unless a shader is selected in the toolbar. The
		// chain's own tick covers loops that do not call this (start menu, chargen).
		shaderPost?.render();
		if (timing && frameStart !== null) {
			timing.finish(frameStart, _t0, _t3, postStart, performance.now());
			frameStart = null;
		}
	};
	drawWorld();

	setPhase("playing");
	eng.guiHooks.gameEnded = (exit) => {
		// Loading a save ends the game too, but arms no script; the name of one that ran long ago stays.
		if (!(getQuitFlag() & QuitFlags.CHANGESCRIPT)) clearNextScript();
		ended = { exit };
	};
	await showPlace();
	mountLab({
		signal: keyboard.signal,
		eng,
		getActor: () => selected[0] ?? party[0],
		setStatus,
	});
	window.__grbBoot = eng; // debug handle
	window.__grbView = view; // debug handle
	window.__grbDraw = drawWorld; // debug handle (rAF is paused on hidden pages)
	window.__grbLayers = () => ({ worldBuf, sceneBuf }); // debug handle
	window.__grbObjects = { interactives, shapeOf }; // debug handle
	// For the release check (tools/release-check.mjs): whether the game waits for files.
	// `__grbControl` comes last: its arrival says that the game is ready.
	window.__grbBusy = () =>
		(opening && enemiesNear()) || pendingLoads.size > 0 || swapping || manualSavePending;
	window.__grbControl = gc; // debug handle

	// Input is SDL's alone (audit-host-input-drivers HIN-2): sdl-input.js feeds @gemrb-js/sdl and
	// the driver's PollEvents/ProcessEvent dispatch to the one EventMgr set at boot. The host
	// only tracks whether the pointer is over the canvas, for GameControl's world gate.
	gc.setPointerOverWorld(false);
	canvas.addEventListener("pointerenter", () => gc.setPointerOverWorld(true), {
		signal: keyboard.signal,
	});
	canvas.addEventListener("pointerleave", () => gc.setPointerOverWorld(false), {
		signal: keyboard.signal,
	});
	// Register this boot's teardown once the frame loop is armed below.
	const teardown = () => {
		stopWarmup();
		if (loopCtl) loopCtl.stopped = true; // frame() returns without re-arming
		refreshCounters = null;
		perfEl.remove();
		// ~WindowManager (WindowManager.cpp:78–86): close all windows and free the
		// queued closed ones' video buffers, so a re-boot leaks nothing (w8 V7).
		eng.guiHooks?.windowManager?.dispose?.();
		if (worldBuf) gameVideo.destroyBuffer(worldBuf);
		if (sceneBuf) gameVideo.destroyBuffer(sceneBuf);
		worldBuf = sceneBuf = null;
		// `~Interface` for the engine that is ending (Interface.cpp:676–699): the cache dispose
		// alone left the boot's module-level closures (the ITM `proftype` cache, `boot.js`'s
		// `activeResourceCache`, the PVRZ page source) to be released *during* the next boot, so a
		// re-boot held two graphs at once (CACHE28-2/6). `frame()` returns on `loopCtl.stopped`
		// above, so nothing touches the torn-down interface; the call is idempotent with boot's
		// own step 0.
		eng.dispose();
	};
	activeTeardown = teardown;

	// Area swap: the engine's per-tick ChangeMap (GameControl.cpp:2726) already
	// entered the destination map (Game.currentArea changed); the host projects it
	// — new floor, interactives, door art, piles, sprites and camera. The floor was
	// prepared by requestDestination before the engine could switch, so the swap is
	// synchronous in the common path (composeAreaView only runs here as a fallback).
	let swapping = false;
	async function swapToArea(ref) {
		swapping = true;
		try {
			setStatus(`Entering ${ref}…`);
			const newMap = eng.game.getCurrentArea();
			const view = preparedViews.get(ref.toUpperCase()) ?? (await prepareArea(ref));
			cleanupSprites(); // free the previous area's decoded frames
			// GemRB keeps one resident map (MAX_MAPS_LOADED 1, Game.cpp:67): evict the old view.
			if (areaName && areaName !== ref.toUpperCase()) preparedViews.delete(areaName);
			area = view;
			areaName = ref.toUpperCase();
			map = newMap;
			rebuildInteractives();
			pileSeen = new WeakSet(interactives.filter((o) => o.container).map((o) => o.container));
			closeLoot();
			gc.overMe = null; // ChangeMap: overMe = nullptr (GameControl.cpp:2738)
			await Promise.all(
				map.actors.flatMap((a) =>
					[a.creLongStrRef, a.creShortStrRef]
						.filter((s) => typeof s === "number" && s >= 0)
						.map((s) => prefetchOrEmpty(s)),
				),
			);
			const pc = eng.game.getFirstSelectedPC(true) ?? party[0];
			if (pc?.Pos) centerOn(pc.Pos);
			areasEl.value = areaName;
			await showPlace();
			await readyFight();
		} finally {
			swapping = false;
		}
	}

	// GemRB's timer gates scripts, effects and projectiles on the same tick.
	// Perf counters + 60 fps cap: rAF follows the display (120/144 Hz screens would
	// double the work), so skip callbacks arriving sooner than one 60 Hz frame.
	// Skipped callbacks neither draw nor tick the engine (the timer is wall-clock).
	const FRAME_MS = 1000 / MAX_FPS;
	const perf = { last: 0, frames: 0, ticks: 0, since: 0 };
	const perfGpu = params.get("perf") === "gpu";
	let lastHUDRefresh = 0;
	const perfDetail = Boolean(params.get("perf"));
	const perfEl = document.createElement("div");
	perfEl.id = "perf";
	perfEl.setAttribute("aria-hidden", "true");
	stage.append(perfEl);
	let rate = "";
	let summary = "";
	let previous = null;
	let reading = false;
	const paintCounters = () => {
		perfEl.textContent = [showRate && rate, summary].filter(Boolean).join(" · ");
	};
	const updateCounters = async (now) => {
		if (!timing || reading) return;
		const period = timing.take();
		const active = timing;
		reading = true;
		try {
			const current = await window.__grbRenderStats(false);
			if (active !== timing || !perfEl.isConnected) return;
			const seconds = previous ? (now - previous.now) / 1000 : 0;
			summary = renderSummary(current, previous?.stats, seconds, period);
			previous = { stats: current, now };
			perfEl.classList.toggle("late", period.late > 0);
			paintCounters();
		} catch (error) {
			mainLogger.warning("Host", "Rendering stats failed: {}", error.message);
		} finally {
			reading = false;
		}
	};
	refreshCounters = () => {
		if (showStats === Boolean(timing)) return paintCounters();
		timing = showStats ? frameTimings(FRAME_MS) : null;
		previous = null;
		summary = "";
		perfEl.classList.remove("late");
		paintCounters();
	};
	refreshCounters();
	// Debug loop control (host-only, for profiling runaway renderers): `?stopAfter=<ms>`
	// halts the frame loop that long after the first frame; `grbDebug.pause()` /
	// `.resume()` / `.stop()` / `.step()` drive it from the dev console, and
	// `.stats()` reports the video driver's live counters.
	let stopAfter = Number(params.get("stopAfter")) || 0;
	loopCtl = { paused: false, stopped: false, steps: 0, start: 0 };
	const dbgLog = (what, data = null) =>
		mainLogger.event(LOG_LEVEL.MESSAGE, "Debug", { stats: data }, "frame loop {}", what);
	globalThis.grbDebug = {
		pause() {
			loopCtl.paused = true;
			dbgLog("paused");
		},
		resume() {
			loopCtl.paused = false;
			stopAfter = 0; // a manual resume lifts the ?stopAfter cap
			if (loopCtl.stopped) {
				loopCtl.stopped = false;
				requestAnimationFrame(frame);
			}
			dbgLog("resumed");
		},
		stop() {
			loopCtl.stopped = true;
			dbgLog("stopped");
		},
		step(n = 1) {
			loopCtl.paused = true;
			loopCtl.steps += n;
			if (loopCtl.stopped) {
				loopCtl.stopped = false;
				requestAnimationFrame(frame);
			}
		},
		stats: () => gameVideo?.getStats?.() ?? null,
	};
	// UE-HOST-1: a frame that throws this many times in a row stops the loop (≈2 s at 60 Hz).
	const FRAME_FAULT_LIMIT = 120;
	const frameFaults = { streak: 0 };
	function frame(now = performance.now()) {
		if (loopCtl.stopped) return;
		if (!loopCtl.start) loopCtl.start = now;
		if (stopAfter && now - loopCtl.start >= stopAfter) {
			loopCtl.stopped = true;
			dbgLog(`stopped by ?stopAfter=${stopAfter}`, gameVideo?.getStats?.() ?? null);
			return;
		}
		requestAnimationFrame(frame);
		// UE-HOST-1 (2026-12-14): rAF is already re-armed, so an engine throw would repeat every
		// frame and only reach the browser console. Log it through mainLogger (rule 12) with the
		// game clock and area, count the repeats, and stop the loop visibly after a bounded run.
		try {
			frameBody(now);
			frameFaults.streak = 0;
		} catch (err) {
			frameFaults.streak++;
			if (frameFaults.streak === 1 || frameFaults.streak === FRAME_FAULT_LIMIT) {
				mainLogger.event(
					LOG_LEVEL.ERROR,
					"Host",
					{
						error: String(err?.stack ?? err?.message ?? err),
						gameTime: eng.game?.gameTime,
						area: eng.game?.currentArea,
						streak: frameFaults.streak,
					},
					"frame loop: the engine threw ({} in a row)",
					frameFaults.streak,
				);
			}
			if (frameFaults.streak >= FRAME_FAULT_LIMIT) {
				loopCtl.stopped = true;
				setStatus(
					`Engine error — loop stopped after ${FRAME_FAULT_LIMIT} failing frames: ${err?.message ?? err}`,
				);
			}
		}
	}
	/** One frame of work; `frame` re-arms rAF and guards it. */
	function frameBody(now) {
		if (loopCtl.paused) {
			if (!loopCtl.steps) return;
			loopCtl.steps--;
		} else if (now - perf.last < FRAME_MS - 1) return; // 1ms slack for rAF jitter
		if (timing) {
			frameStart = performance.now();
			timing.begin(frameStart);
		}
		perf.last = now;
		perf.frames++;
		if (!ended) syncZoom(); // the wheel and the middle button zoom too
		if (now - perf.since >= 1000) {
			const secs = (now - perf.since) / 1000;
			if (perf.since) {
				rate = `${(perf.frames / secs).toFixed(0)} fps · ${(perf.ticks / secs).toFixed(0)} tps${
					perfDetail && !timing
						? ` | upd ${pt.upd.toFixed(1)} floor ${pt.floor.toFixed(1)} ent ${pt.ent.toFixed(1)} post ${pt.post.toFixed(1)} lbl ${pt.lbl.toFixed(1)}${perfGpu ? ` gpu ${pt.gpu.toFixed(1)}` : ""} ms · ${frameWidth}x${frameHeight}`
						: ""
				}`;
				if (timing) void updateCounters(now);
				else paintCounters();
			}
			perf.since = now;
			perf.frames = 0;
			perf.ticks = 0;
		}
		if (now - lastHUDRefresh >= 100) {
			lastHUDRefresh = now;
			// HIDE_CUT law (Interface.cpp:1839–1847, consumed per-frame at :746–755):
			// the engine's View::Invisible flag on each pane window is the truth now.
			// r1019: the canvas HUD needs no DOM gate (WindowManager::DrawWindows
			// skips invisible windows, WindowManager.cpp:285–318), just a refresh.
			hudCanvas?.refresh();
		}
		// GUISAVE.py:31–93 and GUILOAD.py:22–67 leave simulation pause to the underlying top window, and
		// a confirmed load waits for this loop's next timer (GUILOAD.py:113, LOADFREEZE-1).
		// The host suspends the clock during resource loading and the save write.
		if ((opening && enemiesNear()) || pendingLoads.size || swapping || manualSavePending) {
			suspendClock();
			drawWorld();
			return;
		}
		resumeClock();
		const _f0 = performance.now();
		// Sync the real camera region into the engine so script MoveViewPoint centering
		// and clamping use the actual viewport size (GlobalTimer.setMoveViewPort).
		if (!ended) hudCanvas?.holdWorld();
		const advanced = eng.updateGameLoop();
		// The game has ended, and its engine with it: the menu gets a new one (ONEENGINE-1). Another script than
		// Start's, such as the list of saves after a death, still runs here.
		if (ended && (ended.exit || /^Start/i.test(getNextScript()))) {
			loopCtl.stopped = true;
			void startOver(ended.exit ? "welcome" : "game", source, { label, quit: true });
			return;
		}
		if (ended) return drawWorld(); // the windows alone: party, area and piles are gone
		if (advanced) perf.ticks++;
		// No host-side AI (W10-GUISC-4): upstream every creature's decisions are made by
		// its BCS scripts (core/GameScript/*) — there is no idle-retaliation pass in
		// GemRB, and a script-less creature genuinely does nothing. The former host
		// fallback commanded an attack action from the render loop (rules 13/14: an
		// engine decision in the host, plus a per-tick map scan and string compile).
		if (pendingLoads.size) {
			drawWorld();
			return;
		}
		registerPiles(); // pick up loot heaps dropped by dying creatures
		if (lootOpen && !eng.canAccessContainer(lootOpen.actor, lootOpen.obj.container)) closeLoot();
		// ChangeMap switched the engine's current area → project the new map.
		if (!swapping && eng.game.currentArea && eng.game.currentArea.toUpperCase() !== areaName)
			swapToArea(eng.game.currentArea);
		if (advanced) ema("upd", performance.now() - _f0); // ms per ENGINE TICK (ticks run at 15/s, not every frame)
		drawWorld();
		if (perfGpu && ctx) {
			const g0 = performance.now();
			ctx.getImageData(0, 0, 1, 1); // forces the GPU queue to drain
			ema("gpu", performance.now() - g0);
		}
	}
	requestAnimationFrame(frame);
}

// Persist a picked game-folder handle across reloads (the zone dropdown reloads the
// page with ?area=). File System Access handles are structured-cloneable into IDB;
// read permission is re-requested on recovery (a user gesture may be needed).
const IDB_NAME = "grb-js"; // the old project name: renaming it would lose the players' saves
const IDB_STORE = "handles";
function openHandleDb() {
	return new Promise((resolve, reject) => {
		const req = indexedDB.open(IDB_NAME, 1);
		req.onupgradeneeded = () => req.result.createObjectStore(IDB_STORE);
		req.onsuccess = () => resolve(req.result);
		req.onerror = () => reject(req.error);
	});
}
async function saveHandle(handle) {
	const db = await openHandleDb();
	return new Promise((resolve, reject) => {
		const tx = db.transaction(IDB_STORE, "readwrite");
		tx.objectStore(IDB_STORE).put(handle, "gameDir");
		tx.oncomplete = () => resolve();
		tx.onerror = () => reject(tx.error);
	});
}
async function loadHandle() {
	const db = await openHandleDb();
	return new Promise((resolve, reject) => {
		const tx = db.transaction(IDB_STORE, "readonly");
		const q = tx.objectStore(IDB_STORE).get("gameDir");
		q.onsuccess = () => resolve(q.result ?? null);
		q.onerror = () => reject(q.error);
	});
}

// Browser-storage read cache (OPFS) in front of every source: cached browser file → the opened
// folder / HTTP. `?nocache=1` bypasses it; `window.__grbFileCache.clear()` empties it.
function withCache(fs, namespace) {
	if (
		new URLSearchParams(location.search).get("nocache") === "1" ||
		!navigator.storage?.getDirectory
	)
		return fs;
	const cached = new CachedFilesystem(fs, {
		namespace,
		log: (level, msg, data) => logTo(mainLogger, level, "FileCache", msg, data),
	});
	window.__grbFileCache = cached;
	return cached;
}

// One-time import: copy the whole install into OPFS (CachedFilesystem.importAll), so later
// sessions boot from the browser copy alone (ImportedFilesystem) — no folder, no network.
const importButton = document.getElementById("import-game");
const playImportedButton = document.getElementById("play-imported"); // welcome screen
const playCopyButton = document.getElementById("play-copy"); // Game menu
const gb = (n) => `${(n / 1e9).toFixed(2)} GB`;
/** Offer the import once a game booted through the cache (called from boot()). */
function offerImport(label) {
	const cache = window.__grbFileCache;
	if (!cache?.importAll) return;
	importButton.hidden = false;
	importButton.onclick = async () => {
		importButton.disabled = true;
		try {
			const r = await cache.importAll({
				label,
				onProgress: (p) =>
					setStatus(
						`Copying the game into this browser: ${gb(p.bytes)} of ${gb(p.totalBytes)}, ${p.done} of ${p.total} files`,
						{ progress: p.totalBytes ? p.bytes / p.totalBytes : 0 },
					),
			});
			setStatus(
				`Game copied into this browser: ${r.files} files${r.skipped.length ? `, ${r.skipped.length} skipped (storage full?)` : ""}. Start it from the Game menu`,
			);
			importButton.hidden = true;
			await offerImported();
		} catch (err) {
			// rule 12: the status bar is not the dev console — a failed copy names its cause there
			// too, or the only trace is a message the user cannot copy out of the page.
			mainLogger.error(
				"Import",
				"Copying the game into browser storage failed: {}",
				err?.message ?? err,
			);
			setStatus(`Copy failed: ${err.message}`);
		} finally {
			importButton.disabled = false;
		}
	};
}
async function offerImported() {
	if (!navigator.storage?.getDirectory) return;
	const imports = (await ImportedFilesystem.list()).sort((a, b) =>
		String(b.date).localeCompare(String(a.date)),
	);
	const latest = imports[0];
	if (!latest) return;
	const about = `${latest.files} files, ${gb(latest.bytes)}, copied ${latest.date ?? "earlier"}`;
	for (const button of [playImportedButton, playCopyButton]) {
		button.hidden = false;
		button.title = `${latest.label}: ${about}`;
		button.onclick = () => {
			const source = { imported: latest.namespace };
			if (!opens) history.replaceState(null, "", restartAddress(location.href, source));
			return launch(latest.label, () => openImported(latest), source);
		};
	}
}
const openImported = (copy) =>
	openGame(new ImportedFilesystem(copy.namespace, { encoded: true }), copy.label, {
		imported: copy.namespace,
	});

/** The last game this page tried to open, for "Try again". */
let lastOpened = null;
/** Every way into a game goes through here, so every failure is reported the same way. */
async function launch(label, open, source = {}) {
	const attempt = { label, open, source };
	lastOpened = attempt;
	try {
		await open();
	} catch (error) {
		preparing = false;
		if (lastOpened === attempt) reportBootFailure(error, attempt.label);
		else mainLogger.debug("Boot", "Closed game failed: {}", error?.message ?? error);
	}
}
/** Refuse a folder that holds no game before the running one is closed. */
async function openGame(filesystem, label, source) {
	if (!(await filesystem.exists("chitin.key")))
		throw openRefusal("NO_GAME_KEY", `no chitin.key in ${label}`);
	await boot(filesystem, label, source);
}
/** Open a folder handle; the browser may ask the player to allow reading it. */
async function openFolder(dir) {
	const mode = { mode: "read" };
	if (
		(await dir.queryPermission(mode)) !== "granted" &&
		(await dir.requestPermission(mode)) !== "granted"
	)
		throw openRefusal("NO_PERMISSION", `reading ${dir.name} was not allowed`);
	await openGame(withCache(new WebFilesystem(dir), `folder:${dir.name}`), dir.name);
}
/** The welcome screen's first choice: the game played last, one click away. */
function offerResume(label, open, source) {
	const button = document.getElementById("resume");
	button.querySelector(".lbl").textContent = `Continue with ${gameName(label)}`;
	button.onclick = () => launch(label, open, source);
	button.hidden = false;
	offerPrepare(label, open, source);
}

/** The button under the choices. The game played last is the one it is for; without any the player picks a folder. */
const picturesButton = document.getElementById("pictures");
picturesButton.onclick = showPictures;
void shelfOfPictures().then((shelf) => {
	if (!shelf?.entries.length) return;
	const bytes = shelf.entries.reduce((sum, { size }) => sum + size, 0);
	picturesButton.querySelector("small").textContent =
		`${count(shelf.entries.length)} windows, icons and other art, ${megabytes(bytes)} in this browser`;
	picturesButton.hidden = false;
});
const prepareButton = document.getElementById("prepare");
prepareButton.hidden = !("showDirectoryPicker" in window);
prepareButton.onclick = () => {
	preparing = true;
	return chooseGameFolder();
};
function offerPrepare(label, open, source) {
	prepareButton.hidden = false;
	prepareButton.onclick = () => {
		preparing = true;
		return launch(label, open, source);
	};
}

async function chooseGameFolder() {
	if (!("showDirectoryPicker" in window)) {
		const message = "Folder access unavailable. Use Chrome or Edge on a computer.";
		mainLogger.warning("Host", message);
		setStatus(message);
		return;
	}
	let dir;
	try {
		dir = await window.showDirectoryPicker({ id: "game", mode: "read" });
	} catch (error) {
		preparing = false;
		if (error?.name === "AbortError") mainLogger.debug("Host", "folder picker closed");
		else reportBootFailure(error);
		return;
	}
	// a reloaded page still has the address of the game before
	if (!opens) history.replaceState(null, "", restartAddress(location.href, {}));
	await launch(dir.name, async () => {
		// Remember the folder only if it holds a game. The failure is named, never fatal: it
		// can be picked again.
		if (await new WebFilesystem(dir).exists("chitin.key"))
			await saveHandle(dir).catch((err) =>
				mainLogger.event(
					LOG_LEVEL.DEBUG,
					"Host",
					{ error: String(err?.message ?? err) },
					"folder handle not persisted",
				),
			);
		await openFolder(dir);
	});
}
for (const id of ["pick", "start-folder", "failure-folder"])
	document.getElementById(id).addEventListener("click", chooseGameFolder);
document.getElementById("retry").addEventListener("click", () => {
	if (!lastOpened) return location.reload();
	const { label, open, source } = lastOpened;
	if (engineUsed) void startOver("game", source, { label, again: true });
	else void launch(label, open, source);
});
if (!("showDirectoryPicker" in window)) document.body.classList.add("no-folders");

const startupParams = new URLSearchParams(location.search);
const gameUrl = startupParams.get("game");
const imported = startupParams.get("imported");
offerImported().catch((err) =>
	mainLogger.event(
		LOG_LEVEL.DEBUG,
		"Host",
		{ error: String(err?.message ?? err) },
		"imported-game offer failed",
	),
);
/** Open the game now, or wait on the welcome screen for "Continue". */
function openOrOffer(label, open, source) {
	if (!opens) {
		offerResume(label, open, source);
		setPhase("welcome");
		return;
	}
	showLoading(label);
	void launch(label, open, source);
}
if (imported) {
	openOrOffer(
		"",
		async () => {
			const copy = (await ImportedFilesystem.list()).find(
				({ namespace }) => namespace === imported,
			);
			if (!copy) throw new Error("The selected browser copy is unavailable");
			lastOpened.label = copy.label;
			await openImported(copy);
		},
		{ imported },
	);
} else if (gameUrl) {
	const source = { game: gameUrl };
	openOrOffer(
		gameUrl,
		() => openGame(withCache(new HttpFilesystem(gameUrl), `http:${gameUrl}`), gameUrl, source),
		source,
	);
} else if ("indexedDB" in window) {
	// No ?game= — recover a previously picked folder so the zone dropdown's reload keeps
	// working in picked-folder mode. Reading it again may need the player's click.
	loadHandle()
		.then(async (handle) => {
			if (!handle) return setPhase("welcome");
			if (opens && (await handle.queryPermission({ mode: "read" })) === "granted")
				return launch(handle.name, () => openFolder(handle));
			offerResume(handle.name, () => openFolder(handle));
			setPhase("welcome");
		})
		.catch((err) => {
			setPhase("welcome");
			mainLogger.event(
				LOG_LEVEL.ERROR,
				"Host",
				{ error: String(err?.message ?? err) },
				"re-opening the saved folder failed",
			);
		});
} else setPhase("welcome");

// Dev live-reload: scripts/server.mjs pushes an SSE "change" after each esbuild rebuild.
if (typeof __GRB_DEV__ !== "undefined" && __GRB_DEV__) {
	const es = new EventSource("/esbuild");
	es.addEventListener("change", () => location.reload());
}

import { offerInstall, prepareOffline } from "./pwa.js";

if (import.meta.GRB_SITE) {
	offerInstall(window, document.getElementById("install-app"));
	void prepareOffline(navigator, document.getElementById("offline-status"));
}
