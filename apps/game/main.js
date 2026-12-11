// GemRB.js boot host (docs/engine/boot-plan.md). Mounts a real game folder, boots the
// ported engine through the platform proxies, loads the starting area, and draws it.
// Movies skipped; audio is a no-op proxy for now. Actor BAM sprites are a later render
// step — for now actors are marked at their ARE positions over the area floor.
// SPDX-License-Identifier: GPL-2.0-or-later

import {
	ADIRF,
	ASI,
	avatarStance,
	BitOp,
	BlitFlags,
	BufferFormat,
	bootEngine,
	Color,
	CoreSettings,
	composeAreaView,
	EventType,
	FogMapData,
	GEM_ERROR,
	GEM_KEY,
	GEM_MB,
	GEM_OK,
	GS,
	gameplayOptionDefaults,
	getFogRenderer,
	getMusicLoop,
	getWindowManager,
	getWindowPack,
	getWorldMapNames,
	HCStrings,
	hasWideScreenMod,
	IE,
	isBG2OrEE,
	LOG_LEVEL,
	logTo,
	MAX_ORIENT,
	MapDebugFlags,
	mainLogger,
	markupToPlainText,
	Point,
	parseBam,
	Region,
	ScriptableType,
	SLOT_ONLYINVENTORY,
	setVideoDriver,
	TargetMode,
	TYPE_BY_EXT,
} from "@grb/engine";

// Engine log projection (docs/engine/specs/logging.md): every engine and host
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
window.__grbLog = logControl;
mountLogPanel(document.getElementById("log-filter-rows"), logControl, mainLogger);
mountDebugGeometry(document.getElementById("debug-geometry"), logControl);
mountDebugDrawer();
mountSettingsMenu();
mountRangeReadouts();

/** Top-bar "View" popover (index.html #settings-menu): zoom, shader, volume. Host chrome
 * only — each control keeps its own id binding. Closes on Escape, outside click, or the
 * toggle; game hotkeys never fire while a control inside has focus. */
function mountSettingsMenu() {
	const menu = document.getElementById("settings-menu");
	const toggle = document.getElementById("settings-toggle");
	if (!menu || !toggle) {
		mainLogger.warning("Host", "settings menu markup missing (#settings-menu / #settings-toggle)");
		return;
	}
	const setOpen = (open) => {
		menu.hidden = !open;
		toggle.setAttribute("aria-expanded", String(open));
		toggle.classList.toggle("on", open);
	};
	toggle.addEventListener("click", () => setOpen(menu.hidden));
	document.addEventListener("pointerdown", (e) => {
		if (!menu.hidden && !menu.contains(e.target) && !toggle.contains(e.target)) setOpen(false);
	});
	menu.addEventListener("keydown", (e) => {
		if (e.key === "Escape") {
			setOpen(false);
			toggle.focus();
		}
		e.stopPropagation(); // keep game hotkeys out of the popover's controls
	});
}

/** Live "%" readouts next to range inputs (`<output for=…>`). */
function mountRangeReadouts() {
	for (const out of document.querySelectorAll("output[for]")) {
		const input = document.getElementById(out.htmlFor.value);
		if (!input) continue;
		const sync = () => {
			out.textContent = `${input.value}%`;
		};
		input.addEventListener("input", sync);
		sync();
	}
}

/** Debug drawer (index.html #debug-drawer): toggle button + ` key, tabs; open state and tab
 * persisted per browser. Host chrome only — every control inside keeps its own id binding. */
function mountDebugDrawer() {
	const drawer = document.getElementById("debug-drawer");
	const toggle = document.getElementById("debug-toggle");
	if (!drawer || !toggle) return;
	const KEY = "grb.ui.debugDrawer";
	let st = { open: false, tab: "world" };
	try {
		st = { ...st, ...JSON.parse(localStorage.getItem(KEY) ?? "{}") };
	} catch (err) {
		// rule 12: a corrupt/unavailable drawer state resets to the defaults.
		mainLogger.event(
			LOG_LEVEL.DEBUG,
			"Host",
			{ error: String(err?.message ?? err) },
			"debug drawer state unreadable; using defaults",
		);
	}
	const apply = () => {
		drawer.hidden = !st.open;
		toggle.setAttribute("aria-expanded", String(st.open));
		toggle.classList.toggle("on", st.open);
		for (const b of drawer.querySelectorAll("[data-dtab]")) {
			const on = b.dataset.dtab === st.tab;
			b.classList.toggle("on", on);
			b.setAttribute("aria-selected", String(on));
		}
		for (const p of drawer.querySelectorAll("[data-dpane]")) p.hidden = p.dataset.dpane !== st.tab;
		try {
			localStorage.setItem(KEY, JSON.stringify(st));
		} catch (err) {
			// rule 12: the drawer still works, the preference just does not survive a reload.
			mainLogger.event(
				LOG_LEVEL.DEBUG,
				"Host",
				{ error: String(err?.message ?? err) },
				"debug drawer state not persisted",
			);
		}
	};
	const set = (patch) => {
		st = { ...st, ...patch };
		apply();
	};
	toggle.addEventListener("click", () => set({ open: !st.open }));
	// The HUD's log button (grb-toggle-log) opens the Log tab — through the same state,
	// so the choice persists like a manual one.
	window.addEventListener("grb-toggle-log", () => set({ open: true, tab: "log" }));
	document.getElementById("debug-close")?.addEventListener("click", () => set({ open: false }));
	for (const b of drawer.querySelectorAll("[data-dtab]"))
		b.addEventListener("click", () => set({ tab: b.dataset.dtab }));
	window.addEventListener("keydown", (e) => {
		if (e.code !== "Backquote" || e.ctrlKey || e.metaKey || e.altKey) return;
		if (e.target.closest?.("input, select, textarea, [contenteditable]")) return;
		e.preventDefault();
		set({ open: !st.open });
	});
	// keep game hotkeys from firing while typing in the drawer's fields
	drawer.addEventListener("keydown", (e) => {
		if (e.target.closest("input, select, textarea")) e.stopPropagation();
	});
	apply();
}

import { blockCache } from "@grb/platform-web/block-cache";
import { CachedFilesystem, ImportedFilesystem } from "@grb/platform-web/cache-filesystem";
import { createSDLAudio } from "@grb/platform-web/sdl-audio";
import { createSDLInput } from "@grb/platform-web/sdl-input";

// Debug handle: page-wide original-file block cache (stats.reads vs stats.fetches).
window.__grbBlockCache = blockCache;

import { createCanvasVideo } from "@grb/platform-web/canvas-video";
import { webCompression } from "@grb/platform-web/compression";
import { WebFilesystem } from "@grb/platform-web/filesystem";
import { HttpFilesystem } from "@grb/platform-web/http-filesystem";
import { keyEventFromDom, modifiersFromDom as modOf } from "@grb/platform-web/input";
import { SaveFilesystem } from "@grb/platform-web/save-filesystem";
import { createTimeService } from "@grb/platform-web/time";
import { createWebMovieFactory, fitCanvasToStage } from "@grb/platform-web/video";
import { listAreaRefs } from "./area-list.js";
import { bootEntry } from "./boot-entry.js";
import { runCharGenScreen } from "./chargen-screen.js";
import {
	createCharacterExportServices,
	loadHudWindows,
	openHudCanvas,
	prepareHudWindowManager,
} from "./gui-window.js";
import { mountLab } from "./lab.js";
import {
	createLogControl,
	mountDebugGeometry,
	mountLogPanel,
	redrawDebugGeometry,
} from "./log-console.js";
import { createRandomHero } from "./random-hero.js";
import { parseShaderParams } from "./shader-lib.js";
import { createShaderPost } from "./shader-post.js";
import { resolveShader, shaderRegistry } from "./shaders/index.js";

const canvas = document.getElementById("view");
const statusEl = document.getElementById("status");
const emptyEl = document.getElementById("empty");
/** Gold the `?debug=1` preview party starts with (host harness convenience, owner
 * request — shops/identify/temples need money; never applied to a real campaign). */
const DEBUG_PARTY_GOLD = 9000;
// Debug harness only (owner request, r2280): a mixed level-7 party of five — the race,
// class, alignment, ability, spell and item picks a player could make in chargen, using
// stock resrefs shared by BG:EE, BG2:EE and IWD:EE, placed by the chargen gear law. Each member runs the stock party-AI
// script SCRPDESC.2da describes for its class (scripts/*.BS), so with party AI on the
// party fights back on its own. Races and alignments are RACE.IDS / ALIGNMEN.IDS values.
const DEBUG_PARTY = [
	{
		name: "Brogan",
		classId: 2, // FIGHTER
		race: 4, // DWARF
		sex: 1,
		alignment: 0x11, // LAWFUL_GOOD
		abilities: { str: 18, strextra: 76, dex: 15, con: 17, int: 9, wis: 10, chr: 8 },
		items: [
			{ ref: "HAMM01", slot: "WEAPON" }, // War Hammer
			{ ref: "PLAT01", slot: "ARMOUR" }, // Plate Mail Armor
			{ ref: "SHLD05", slot: "SHIELD" }, // Large Shield
			{ ref: "HELM01", slot: "HELM" }, // Helmet
			{ ref: "POTN08", slot: "ITEM" }, // Potion of Healing
			{ ref: "POTN52", slot: "ITEM" }, // Potion of Extra Healing
		],
		spells: [],
		script: "FIGHTER1", // PALADIN MELEE
	},
	{
		name: "Aelis",
		classId: 3, // CLERIC
		race: 1, // HUMAN
		sex: 2,
		alignment: 0x11, // LAWFUL_GOOD
		abilities: { str: 14, dex: 10, con: 15, int: 11, wis: 18, chr: 13 },
		items: [
			{ ref: "BLUN04", slot: "WEAPON" }, // Mace
			{ ref: "CHAN01", slot: "ARMOUR" }, // Chain Mail
			{ ref: "SHLD03", slot: "SHIELD" }, // Medium Shield
			{ ref: "HELM01", slot: "HELM" }, // Helmet
			{ ref: "POTN08", slot: "ITEM" },
		],
		// Bless, Cure Light Wounds, Command, Protection From Evil · Aid, Hold Person,
		// Chant · Dispel Magic, Glyph of Warding · Cure Serious Wounds
		spells: [
			"SPPR101",
			"SPPR103",
			"SPPR102",
			"SPPR107",
			"SPPR201",
			"SPPR208",
			"SPPR203",
			"SPPR303",
			"SPPR304",
			"SPPR401",
		],
		script: "CLERIC1", // CLERIC AGGRESSIVE
	},
	{
		name: "Selune",
		classId: 1, // MAGE
		race: 2, // ELF
		sex: 2,
		alignment: 0x31, // CHAOTIC_GOOD
		abilities: { str: 9, dex: 17, con: 14, int: 18, wis: 12, chr: 11 },
		items: [
			{ ref: "STAF01", slot: "WEAPON" }, // Quarterstaff
			{ ref: "CLCK01", slot: "CLOAK" }, // Cloak of Protection +1
			{ ref: "WAND02", slot: "ITEM" }, // Wand of Fear
			{ ref: "POTN08", slot: "ITEM" },
		],
		// Magic Missile, Sleep, Shield, Grease · Melf's Acid Arrow, Mirror Image, Web ·
		// Fireball, Haste · Ice Storm
		spells: [
			"SPWI112",
			"SPWI116",
			"SPWI114",
			"SPWI101",
			"SPWI211",
			"SPWI212",
			"SPWI215",
			"SPWI304",
			"SPWI305",
			"SPWI404",
		],
		script: "MAGE1", // WIZARD AGGRESSIVE
	},
	{
		name: "Pip",
		classId: 4, // THIEF
		race: 5, // HALFLING
		sex: 1,
		alignment: 0x32, // CHAOTIC_NEUTRAL
		abilities: { str: 12, dex: 18, con: 15, int: 13, wis: 9, chr: 11 },
		items: [
			{ ref: "SW1H07", slot: "WEAPON" }, // Short Sword
			{ ref: "BOW05", slot: "WEAPON" }, // Shortbow
			{ ref: "AROW01", slot: "QUIVER", count: 40 }, // Arrows
			{ ref: "LEAT04", slot: "ARMOUR" }, // Studded Leather Armor
			{ ref: "POTN08", slot: "ITEM" },
		],
		spells: [],
		script: "THIEF3", // THIEF ADVENTURER
	},
	{
		name: "Fenwick",
		classId: 11, // DRUID
		race: 3, // HALF_ELF
		sex: 1,
		alignment: 0x22, // NEUTRAL
		abilities: { str: 13, dex: 14, con: 15, int: 12, wis: 17, chr: 16 },
		items: [
			{ ref: "STAF01", slot: "WEAPON" }, // Quarterstaff
			{ ref: "SLNG01", slot: "WEAPON" }, // Sling
			{ ref: "BULL01", slot: "QUIVER", count: 40 }, // Bullets
			{ ref: "LEAT01", slot: "ARMOUR" }, // Leather Armor
			{ ref: "POTN08", slot: "ITEM" },
		],
		// Cure Light Wounds, Shillelagh, Sanctuary · Barkskin, Slow Poison, Chant ·
		// Call Lightning, Dispel Magic · Cure Serious Wounds
		spells: [
			"SPPR103",
			"SPPR110",
			"SPPR109",
			"SPPR202",
			"SPPR212",
			"SPPR203",
			"SPPR302",
			"SPPR303",
			"SPPR401",
		],
		script: "CLERIC3", // DRUID OFFENSIVE/DEFENSIVE
	},
];
// The engine Video over this canvas. The default is the engine's own port of GemRB's
// SDL 2 driver (plugins/SDLVideo/SDL20Video.js) on @grb/sdl's WebGL2 renderer
// (`&sdl=pixi`: PixiJS renderer under the same SDL API). `?video=canvas` selects the
// older canvas 2D driver, `?video=pixi` the PixiJS driver (docs/engine/pixi-renderer-plan.md).
// GL drivers are created asynchronously at the start of boot(), before any draw,
// because one canvas element cannot hold a 2d and a GL context at once.
const videoParam = new URLSearchParams(location.search).get("video");
const videoBackend = videoParam === "canvas" || videoParam === "pixi" ? videoParam : "sdl";
let video = videoBackend === "canvas" ? createCanvasVideo(canvas) : null;

// --- GLSL post-processing over the rendered game canvas (host-only) ---
// A WebGL overlay canvas (shader-post.js) samples the game canvas every frame and runs
// libretro-style shaders over it. Works with the canvas 2D driver and with the default
// SDL WebGL2 driver (preserveDrawingBuffer: true, so the presented frame is readable);
// only the Pixi backend is excluded. We must not grab a 2d context on the game canvas
// before the GL driver does, hence the backend check in applyShaderPost.
let shaderPost = null;
const shaderEl = document.getElementById("shader");
const SHADER_STORAGE_KEY = "grb.shader";

/** Persist the shader dropdown choice across reloads (best effort, logged on failure). */
function persistShaderChoice(value) {
	try {
		localStorage.setItem(SHADER_STORAGE_KEY, value);
	} catch (error) {
		mainLogger.warning("Config", "Could not save shader choice: {}", error.message);
	}
}

/** The last persisted shader choice ("off"/absent = none). */
function persistedShaderChoice() {
	try {
		return localStorage.getItem(SHADER_STORAGE_KEY) ?? "";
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
 * Apply a toolbar/`?shader=` selection: "off", a registry name ("xbr-lv2") or a raw
 * shader URL. Logs every refusal/failure (rule 12) — never fails silently.
 *
 * @param {string} value
 */
async function applyShaderPost(value) {
	const log = (msg) => mainLogger.event(LOG_LEVEL.WARNING, "ShaderPost", {}, "{}", msg);
	if (!value || value === "off") {
		shaderPost?.setEnabled(false); // hide the overlay, never leave a frozen frame
		persistShaderChoice("off");
		mainLogger.event(LOG_LEVEL.MESSAGE, "ShaderPost", {}, "post-processing off");
		return;
	}
	// The overlay samples the game canvas as a texture. That works for the canvas 2D
	// driver and for the default SDL WebGL2 driver (packages/sdl/src/render/webgl.js
	// creates its context with preserveDrawingBuffer: true, so the presented frame
	// stays readable after SDL_RenderPresent). The Pixi backend does not preserve its
	// drawing buffer, so it cannot be re-sampled — use the default driver instead.
	if (videoBackend === "pixi") {
		log(
			`shader "${value}" skipped: the Pixi backend does not preserve its drawing buffer — use the default SDL driver or ?video=canvas`,
		);
		if (shaderEl) shaderEl.value = "off";
		return;
	}
	try {
		const { passes } = await resolveShader(value);
		const overrides = parseShaderParams(new URLSearchParams(location.search).getAll("shaderParam"));
		if (!shaderPost)
			shaderPost = createShaderPost({
				sourceCanvas: canvas,
				shaders: passes,
				paramOverrides: overrides,
				log,
			});
		else shaderPost.setShader(passes); // reuse the overlay/WebGL context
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
		window.__grbShader = shaderPost; // console handle: __grbShader.setParam("XBR_Y_WEIGHT", 60)
		persistShaderChoice(value);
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
	shaderEl.onchange = () => {
		applyShaderPost(shaderEl.value);
	};
}
/** Opaque black for the replace-fill bases (host paint constants). */
const BLACK = { r: 0, g: 0, b: 0, a: 255 };
const time = createTimeService();

const setStatus = (msg) => {
	statusEl.textContent = msg;
	statusEl.title = msg; // full text when the bar truncates it
	// Tone for the status pill only (host chrome); the message itself is unchanged.
	statusEl.dataset.tone = /\b(fail|failed|error|unavailable|could not|cannot)\b/i.test(msg)
		? "error"
		: /…$/.test(msg)
			? "busy"
			: "info";
};

function reportBootFailure(error) {
	const message = error?.message ?? String(error);
	setStatus(`boot failed: ${message}`);
	mainLogger.event(LOG_LEVEL.ERROR, "Boot", { stack: error?.stack }, "boot failed: {}", message);
}

/** Audio output: SDL2 + SDL_mixer (@grb/sdl) on Web Audio, so GemRB's plugins/SDLAudio is the
 * driver (rule 23). The AudioContext may start suspended until a user gesture; resume it on
 * the first pointer or key input. */
const sdlAudio = createSDLAudio({
	log: (level, msg) =>
		mainLogger.event(
			level === "error" ? LOG_LEVEL.ERROR : LOG_LEVEL.WARNING,
			"Audio",
			{},
			"{}",
			msg,
		),
});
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
// The set is cleared per area (cleanupSprites) so each area re-reports its gaps.
const warnedResources = new Set();
const warnMissing = (msg) => {
	if (warnedResources.has(msg)) return;
	warnedResources.add(msg);
	mainLogger.warning("CharAnimations", "missing resource: {}", msg);
};

async function readSaveSlot(filesystem, directory, worldMap) {
	if (
		directory
			.split("/")
			.some((part) => !part || part === "." || part === ".." || part.includes("\\"))
	)
		throw new Error("The save folder must be a relative path inside the game root");
	const read = async (name) => {
		const path = `${directory}/${name}`;
		const file = await filesystem.open(path);
		try {
			return await (file.read?.(0, file.size) ?? file.readSync(0, file.size));
		} finally {
			await file.close?.();
		}
	};
	// Interface.cpp:2541–2544 reads the classic loose WMP by WorldMapName.
	// Keep accepting baldur.wmp for folders made with the earlier browser loader.
	const map = [`${worldMap.toLowerCase()}.wmp`, "baldur.wmp"].find((name) =>
		filesystem.existsSync(`${directory}/${name}`),
	);
	const [gam, sav, wmp] = await Promise.all([
		read("baldur.gam"),
		read("baldur.sav"),
		map ? read(map) : undefined,
	]);
	mainLogger.event(
		LOG_LEVEL.MESSAGE,
		"SaveGame",
		{ gam: gam.length, sav: sav.length, wmp: wmp?.length ?? 0, map: map ?? null },
		"Read save folder {}",
		directory,
	);
	return { gam, sav, wmp };
}

let activeKeyboard = null;
// Per-boot teardown for resources that outlive the listeners' AbortSignal:
// the rAF frame loop and the ResizeObserver are stopped/disconnected on re-boot
// (the toolbar "Open" button re-runs boot()), otherwise the previous engine
// keeps ticking and double-drawing on the same canvas (audit H-1).
let activeTeardown = null;

async function boot(gameFilesystem, label, source = {}) {
	activeKeyboard?.abort();
	activeTeardown?.(); // stop the previous boot's frame loop + observers (H-1)
	activeTeardown = null;
	const keyboard = new AbortController();
	activeKeyboard = keyboard;
	let loopCtl = null; // assigned when the frame loop is armed; teardown reads it
	const params = new URLSearchParams(location.search);
	const saveSlot = params.get("save");
	// A GL driver (SDL or Pixi) must exist before anything grabs a 2d context on
	// `canvas`; on failure the canvas driver takes over (plan §4 fallback, logged per rule 12).
	if (!video) {
		try {
			if (videoBackend === "sdl") {
				const { createSDLVideo } = await import("@grb/platform-web/sdl-video");
				// the default is @grb/sdl's own WebGL2 renderer; ?sdl=pixi opts into PixiJS
				// the GUIW10 frame below is the video mode; CoreSettings defaults stand in for
				// GemRB.cfg (ScaleQuality "best", GamepadSupport 1 — InterfaceConfig.h)
				video = await createSDLVideo(canvas, {
					backend: params.get("sdl") ?? "webgl",
					width: 1024,
					height: 768,
					config: new CoreSettings(),
				});
			} else {
				const { createPixiVideo } = await import("@grb/platform-web/pixi-video");
				video = await createPixiVideo(canvas);
			}
			console.info(`${videoBackend} video driver active`, video.getStats());
		} catch (error) {
			mainLogger.event(
				LOG_LEVEL.ERROR,
				"Boot",
				{ stack: error?.stack },
				"{} video driver failed: {} — falling back to the canvas driver",
				videoBackend,
				error?.message ?? String(error),
			);
			video = createCanvasVideo(canvas);
		}
	}
	// Video.cpp:54–69 uses one video mode for the world and CHU placements.
	// Keep GUIW10's authored frame. Viewport changes only affect the host letterbox.
	const stage = document.getElementById("stage");
	const frameWidth = 1024;
	const frameHeight = 768;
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
	canvas.style.imageRendering = "pixelated";
	const fitCanvas = () => fitCanvasToStage(canvas, stage);
	fitCanvas();
	const viewportObserver = new ResizeObserver(fitCanvas);
	viewportObserver.observe(stage);
	keyboard.signal.addEventListener("abort", () => viewportObserver.disconnect(), { once: true });
	const worldMap = saveSlot && params.get("saveWorldMap") === "WORLDM25" ? "WORLDM25" : "WORLDMAP";
	const loadButton = document.getElementById("load-game");
	const saveButton = document.getElementById("save-game");
	loadButton.disabled = true;
	saveButton.disabled = true;
	saveButton.onclick = null;
	setStatus(`booting ${label}…`);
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
			worldMap,
			globalScript: worldMap === "WORLDM25" ? "BALDUR25" : "BALDUR",
			MultipleQuickSaves: params.get("multipleQuickSaves") === "1",
		},
		video,
		makeMoviePlayer: createWebMovieFactory(
			canvas,
			gameFilesystem.inner ?? gameFilesystem, // Stream original media past the byte cache.
			keyboard.signal,
			() => eng.dictionary.get("Volume Movie") ?? 100,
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
		location.assign(url.toString());
	};
	// Skip the creation windows: a new campaign with a random hero (?hero=random).
	const randomHeroButton = document.getElementById("random-hero");
	randomHeroButton.hidden = false;
	randomHeroButton.onclick = () => {
		const url = new URL(location.href);
		for (const key of ["save", "debug", "area"]) url.searchParams.delete(key);
		url.searchParams.set("hero", "random");
		location.assign(url.toString());
	};
	const gameplayConfigKey = "grb.gameplayOptions";
	const getGameplayOption = (name) =>
		name === "Difficulty Level"
			? eng.game.difficulty
			: (eng.dictionary.get(name) ?? gameplayOptionDefaults[name]);
	try {
		const saved = JSON.parse(localStorage.getItem(gameplayConfigKey) ?? "{}");
		for (const name of Object.keys(gameplayOptionDefaults)) {
			if (Number.isSafeInteger(saved?.[name]) && saved[name] >= 0) {
				eng.setGameplayOption(name, saved[name], { startup: true });
			}
		}
	} catch (error) {
		mainLogger.warning("Config", "Could not restore gameplay options: {}", error.message);
	}
	const saveGameplayConfig = () => {
		const options = Object.fromEntries(
			Object.keys(gameplayOptionDefaults).map((name) => [name, getGameplayOption(name)]),
		);
		try {
			localStorage.setItem(gameplayConfigKey, JSON.stringify(options));
			return true;
		} catch (error) {
			mainLogger.warning("Config", "Could not save gameplay options: {}", error.message);
			return false;
		}
	};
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
	// logger, shown in the debug drawer's Log tab; mountDebugDrawer owns the
	// grb-toggle-log listener (once per page, through its persisted state).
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
				setStatus(`area ${key} failed: ${err?.message ?? err}`);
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
		getScreenSize: () => ({ w: canvas.width, h: canvas.height }),
	});
	keyboard.signal.addEventListener("abort", () => preparedHud.manager.dispose(), { once: true });
	const hudPack = getWindowPack({
		width: canvas.width,
		height: canvas.height,
		isAnyEE: eng.isEE,
		hasChu: (name) => eng.gameData.exists(name, TYPE_BY_EXT.chu, true),
		// GUICommon.py:44 — upstream asks GameCheck.HasWideScreenMod() itself; the engine
		// facade answers it from weidu.log through boot's readTextFile seam (wave-17 S6-10),
		// so the host computes no policy of its own.
		hasWideScreenMod: hasWideScreenMod(eng.guiScriptSvc()),
	});
	eng.guiHooks.windowPack = () => hudPack; // GUICommon.py:21–71, MessageWindow.py:23

	// Opening a folder is the ordinary entry (no quickstart): the engine armed its first
	// GUI script at Init ("Start", Interface.cpp:408) and the pre-game loop below runs that
	// game's own start flow. Only a dev URL param skips it.
	const { debugMode, randomHero, provisional, pregame } = bootEntry({
		saveSlot,
		params,
		isBG2OrEE: isBG2OrEE(eng),
	});
	// A dev entry enters a game directly, so the armed start script must not run over it.
	if (!pregame) eng.clearNextScript();
	let loadedCampaign = Boolean(saveSlot);
	// Game.cpp:393–431: START selects the row in STARTARE for this game mode.
	const startRow = eng.cache.peekTable("START")?.getField("NORMAL", "AREA") ?? "START_AREA";
	const startTable = eng.cache.peekTable("STARTARE");
	const startArea = startTable?.getRow(startRow)?.[0];
	let areaName;
	let savedLeader = null;
	let hero = null;
	if (saveSlot) {
		setStatus("loading saved campaign…");
		await eng.loadSavedGame(await readSaveSlot(filesystem, saveSlot, worldMap));
		if (worldMap === "WORLDM25") eng.guiScriptSvc().setVar("oldgame", 0);
		// Interface.cpp:864–876 enters the first selected PC's area (slot 1 as fallback).
		eng.game.consolidateParty();
		savedLeader = eng.game.getFirstSelectedPC(true);
	} else if (randomHero) {
		// Dev path: the ported chargen laws with random picks, then CharGenEnd → EnterGame.
		setStatus("creating a random hero…");
		const result = await createRandomHero(eng);
		if (!result) throw new Error("Random hero creation failed (see the log)");
		hero = result.pc;
	} else if (pregame) {
		setStatus("start menu…");
		emptyEl.style.display = "none";
		const entry = await runCharGenScreen(eng, canvas, video, preparedHud, {
			saveConfig: saveGameplayConfig,
			signal: keyboard.signal,
		});
		if (keyboard.signal.aborted) {
			eng.cache.dispose();
			return;
		}
		if (!entry) {
			preparedHud.manager.dispose();
			emptyEl.style.display = "";
			setStatus("Campaign closed");
			return;
		}
		loadedCampaign = entry.saved;
		if (loadedCampaign) savedLeader = entry.pc;
		else hero = entry.pc;
	}
	if (loadedCampaign) {
		areaName = (savedLeader?.AreaName || eng.game.currentArea).toUpperCase();
	} else {
		if (pregame) {
			if (!hero) throw new Error("Character generation did not enter the game");
			// CreatePlayer joined with JP_INITPOS (GameData.cpp:100–104, Game.cpp:393–431).
			areaName = hero.AreaName.toUpperCase();
		} else {
			if (!startArea) throw new Error("Campaign start area is missing from START/STARTARE");
			areaName = (debugMode ? params.get("area") || startArea : startArea).toUpperCase();
			// Debug area jumps still need the global NPC roster from BALDUR.GAM.
			setStatus("loading campaign and persistent characters…");
			await eng.loadCampaignTemplate();
		}
		eng.game.setControlStatus(GS.DIALOGMASK, BitOp.NAND); // New campaigns open with the compact log.
		// Provisional protagonist (CharGen.py:20 / CharGenEnd.py:112–140).
		const startingParty = pregame
			? []
			: debugMode
				? DEBUG_PARTY.map((member) => eng.createPartyMember({ level: 7, ...member }))
				: [
						eng.createPartyMember({
							classId: 2,
							level: 7,
							animId: 0x6000,
							name: "FIGHTER",
							abilities: { str: 18, strextra: 50, dex: 14, con: 16 },
						}),
					];
		for (const pc of startingParty) {
			eng.game.joinParty(pc);
			if (!debugMode)
				eng.game.initActorPos(pc); // Game.cpp:393–431
			else {
				pc.AreaName = ""; // preview placement happens once the chosen area is loaded
				// FillPlayerInfo (GUIScript.cpp:6035–6377, UpdateAnimationID at :6343): the race/gender/class animation once
				// the member is in the party (UpdateAnimationID changes only PCs).
				const code = pc.updateAnimationID(false);
				if (code !== 0)
					mainLogger.event(
						LOG_LEVEL.WARNING,
						"Host",
						{ code, pc: pc.getScriptName() },
						"debug party: UpdateAnimationID returned {} for {}",
						code,
						pc.getScriptName(),
					);
			}
		}
		if (!pregame) {
			// Host-built parties start with party AI on, as GemRB's own setup script does for
			// its demo (demo/SetupGame.py:18 GameSetScreenFlags(GS_PARTYAI, OP_OR)). Chargen
			// and saved games keep the GAM's ControlStatus (GAMImporter).
			eng.game.setControlStatus(GS.PARTYAI, BitOp.OR);
		}
		eng.game.consolidateParty(); // Interface.cpp:864–874: roster precedes map entry
		// Debug harness only (owner request): the preview party starts with money so
		// shops, identify, temples and donations are testable without loot grinding.
		// Game::PartyGold is plain state (GAMImporter sets it from the saved GAM,
		// GAMImporter.js:137) — this is the same field, not a new mechanism.
		if (debugMode) {
			// A debug area jump skips the campaign start script. Match the journal's
			// chapter-zero display for the uninitialized chapter (GUIJRNL.py:80–82).
			if (eng.guiScript.getGameVar("chapter") === 0xffffffff) eng.game.locals.set("CHAPTER", 0);
			eng.game.partyGold = DEBUG_PARTY_GOLD;
			mainLogger.event(
				LOG_LEVEL.MESSAGE,
				"Host",
				{ gold: eng.game.partyGold },
				"debug party starts with {} gold",
				eng.game.partyGold,
			);
		}
		if (!debugMode && !pregame) areaName = startingParty[0].AreaName.toUpperCase();
	}
	const campaignLabel = loadedCampaign
		? "Saved campaign"
		: debugMode
			? "Debug party"
			: randomHero
				? "New campaign · random hero"
				: pregame
					? "New campaign"
					: "New campaign · provisional fighter (?chargen=0)";
	const party = eng.game.pcs;
	setStatus(`loading ${areaName}…`);

	const vp = gc.viewport;
	gc.setFrameSize(canvas.width, canvas.height);
	// TEMP (owner): edge scrolling is off until the CHU HUD owns the screen.
	// Upstream's GameControl frame is the whole window (GameControl.cpp:1667–1714),
	// so a pointer can never leave it; the interim DOM layout lets the pointer sit
	// outside the canvas, and the host then reports positions outside the frame.
	// OnGlobalMouseMove insets the mask by ExpandAllSides(-EdgeScrollOffset), so a
	// NEGATIVE offset grows it symmetrically: mask.x = frame.x + offset stays left
	// of every position and mask.x + w = frame.right - offset stays right of every
	// position, i.e. no edge scroll. (A positive offset shifts the mask instead and
	// makes every position scroll up-left.) Remove when the frame covers the viewport.
	// The value goes into the config GameControl reads (GameControl.cpp:1683), never
	// into the control itself (wave-15 W15-12).
	eng.config.EdgeScrollOffset = -1e7;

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
	const syncZoom = () => {
		const scale = gc.getScalePercent();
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
		syncZoom();
		canvas.focus();
	};
	canvas.addEventListener("wheel", () => queueMicrotask(syncZoom), {
		passive: true,
		signal: keyboard.signal,
	});
	syncZoom();
	const debugButton = document.getElementById("debug-party");
	debugButton.disabled = false;
	debugButton.onclick = () => {
		const url = new URL(location.href);
		url.searchParams.delete("save");
		url.searchParams.set("debug", "1");
		url.searchParams.set("area", areaName);
		location.assign(url.toString());
	};
	const campaignButton = document.getElementById("campaign");
	campaignButton.hidden = !debugMode && !loadedCampaign;
	function returnToCampaign() {
		const url = new URL(location.href);
		for (const key of ["debug", "area", "save", "saveWorldMap", "hero"])
			url.searchParams.delete(key);
		location.assign(url.toString());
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
	// ?shader=<name|url> pre-selects a post-processing shader (the toolbar dropdown
	// mirrors it); without the param, restore the last persisted choice.
	const initialShader = params.get("shader") ?? persistedShaderChoice();
	if (initialShader && initialShader !== "off") {
		if (shaderEl) shaderEl.value = initialShader;
		await applyShaderPost(initialShader);
	}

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
	// Fog-of-war overlay (FogRenderer.cpp:46–108): the engine maintains the explored/visible
	// masks (Map.updateFog each tick) and draws the fog. The layer is rebuilt only when the
	// camera cell window or the masks change (GemRB redraws every frame; per-cell canvas calls
	// are too costly in JS to repeat 60 times a second).
	// The engine's Video over the viewport canvas (canvas driver, @grb/platform-web/canvas-video).
	// Milestone 1 of moving world drawing into the engine (decisions.md 2026-11-19): the fog
	// layer is drawn by the engine FogRenderer through it — FillFog rects and the fogowar BAM
	// borders with their per-direction mirrors (FogRenderer.cpp:186–189,389–393).
	const gameVideo = video; // one engine Video for the whole screen (SDLVideo.cpp:368–482)
	// ?video=sdl: input runs the upstream way — host input becomes SDL events
	// (platform-web sdl-input.js), SDLVideoDriver::PollEvents/ProcessEvent (run in
	// SwapBuffers) dispatches them to EventMgr. The host listeners below stand down.
	const sdlInput = gameVideo.SDL
		? createSDLInput(gameVideo.SDL, canvas, { signal: keyboard.signal })
		: null;
	if (sdlInput) {
		// the driver's `core->` seam (SDLVideo.js header)
		gameVideo.core = {
			config: eng.config ?? {},
			getGameControl: () => gc,
			// GetMoviePlayer (SDLVideo.cpp:135) — `core->`'s answer is the Interface's live player
			// (Interface.h:358), so the driver's `PlayingMovie()` gate blocks compositing and events
			// while the movie the web factory is playing runs. It was `() => null`, which made the gate
			// permanently false and left the ported MoviePlayer law unreachable (wave-17 S1-01).
			getMoviePlayer: () => eng.getMoviePlayer?.() ?? null,
			askAndExit: () => eng.askAndExit(),
			setPause: (on) => eng.setPause(on),
			// SDL20Video.cpp:973–978 core->GetMusicLoop().Pause()/Resume()
			pauseMusic: () => getMusicLoop()?.pause(),
			resumeMusic: () => getMusicLoop()?.resume(),
		};
	}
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
			pc.setPosition(startPos, true);
			if (arrival?.face >= 0) pc.setOrientation?.(arrival.face, false);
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

	const sprites = map.actors.length; // engine CharAnimations load on first draw

	const selected = eng.game.selected;
	const setSelection = (actors) => {
		eng.game.selectActor(null, false);
		for (const a of actors) if (eng.game.pcs.includes(a)) eng.game.selectActor(a, true);
	};
	if (!loadedCampaign) setSelection(party); // saved selection is already restored by GAM

	// One viewport frame: floor source-rect blit + culled actors under the camera transform.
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
		pause: () => eng.setPause(!eng.isPaused(), { forced: true }),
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
		getActive: () => hudTopPage(),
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
	const saveOperation = async (write, success, failure) => {
		if (manualSavePending || saveButton.onclick !== openSaveScreen) {
			mainLogger.event(
				LOG_LEVEL.WARNING,
				"SaveGame",
				{ manualSavePending, attached: saveButton.onclick === openSaveScreen },
				"Save request ignored: {}",
				manualSavePending ? "another save is in progress" : "this game is no longer active",
			);
			return false;
		}
		saveButton.disabled = true;
		loadButton.disabled = true;
		manualSavePending = true;
		try {
			const result = await saves.commitNow(write);
			mainLogger.event(
				result === GEM_OK ? LOG_LEVEL.MESSAGE : LOG_LEVEL.WARNING,
				"SaveGame",
				{ result },
				"{}",
				result === GEM_OK ? success : `${failure} (engine result ${result})`,
			);
			if (saveButton.onclick === openSaveScreen) setStatus(result === GEM_OK ? success : failure);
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
		} finally {
			manualSavePending = false;
			if (saveButton.onclick === openSaveScreen) {
				saveButton.disabled = false;
				loadButton.disabled = false;
			}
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
				getScreenSize: () => ({ w: canvas.width, h: canvas.height }),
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
		// Video::SetEventMgr (Video.cpp:166–171, Interface.cpp:1086–1092): the driver's
		// ProcessEvent dispatches to the HUD's EventMgr from now on.
		if (sdlInput) gameVideo.setEventMgr(hudCanvas.events);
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
	})().catch((error) =>
		mainLogger.warning("GUI", "Could not open authored HUD: {}", error.message),
	);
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
		if (pendingLoads.size || swapping) {
			setStatus("Wait for the area to finish loading");
			return;
		}
		if (!hudCanvas) {
			warnNoHud("SaveWindow");
			setStatus("Could not open the save screen");
			return;
		}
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
		location.assign(url.toString());
	}
	loadButton.onclick = () => hudCanvas?.openLoadWindow() ?? warnNoHud("LoadWindow");
	const highlightCreaturesEl = document.getElementById("highlight-creatures");
	// --- World drawing: the engine's GameControl::DrawSelf → Map::DrawMap (decisions.md
	// 2026-11-19, draw-move milestone 2). The engine draws the world 1:1 into a driver buffer
	// the size of the visible world rect; the host scales that buffer onto the canvas (zoom is
	// a host feature) and keeps only DOM text and HUD on top.
	let worldBuf = null;
	// Screen-sized scene buffer pushed below the GUI buffers, so SwapBuffers
	// composites world → windows → HUD in upstream order (Interface.cpp:1061–1066,
	// SDL20Video.cpp:293–313). Upstream the world draws inside gameWin; the host
	// keeps its zoomed world raster as the bottom layer instead.
	let sceneBuf = null;
	// Per-stage frame timings (EMA, ms), shown in the fps overlay: map draw / present / labels.
	const pt = { upd: 0, floor: 0, ent: 0, post: 0, lbl: 0, gpu: 0 };
	const ema = (k, v) => {
		pt[k] += (Math.min(v, 50) - pt[k]) * 0.1; // clamp startup/GC stalls so one outlier doesn't linger
	};
	// The engine draws its own cursor: WindowManager::DrawMouse calls DrawCursor
	// (WindowManager.cpp:492–495, 499–527) into the HUD buffer that drawWindows composites
	// onto this canvas, so the host paints no arrow of its own (rule 13).
	const drawWorld = () => {
		const _t0 = performance.now();
		// GameControl::WillDraw (GameControl.cpp:406–463): cursor, scrolling, rect highlight.
		if (eng.game.getCurrentArea() === map) gc.willDraw();
		const sw = canvas.width / view.zoom;
		const sh = canvas.height / view.zoom;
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
		if (!sceneBuf || sceneBuf.size().w !== canvas.width || sceneBuf.size().h !== canvas.height) {
			if (sceneBuf) gameVideo.destroyBuffer(sceneBuf);
			sceneBuf = gameVideo.createBuffer(
				new Region(0, 0, canvas.width, canvas.height),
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
		// The host's camera/zoom is the platform seam: sync the engine viewport to the
		// world rect being rastered, then DrawSelf/OverHeadMsg::Draw read it (:592, :170).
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
			gc.drawSelf(gameVideo, worldScreen, worldScreen);
		} finally {
			if (params.get("nofog")) gc.mapDebugFlags = engineDebugFlags;
		}
		gameVideo.setScreenClip(null);
		gameVideo.popDrawingBuffer();
		const _t1 = performance.now();
		// SDL20Video.cpp:443–452 scales the world raster into the presentation target.
		gameVideo.drawRect(new Region(0, 0, canvas.width, canvas.height), BLACK, true);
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
		if (isWorldInputBlocked()) {
			// "#0008" input-block darkening (UpdateRenderTarget: BLENDED → source-over).
			gameVideo.drawRect(
				new Region(0, 0, canvas.width, canvas.height),
				{ r: 0, g: 0, b: 0, a: 136 },
				true,
				BlitFlags.BLENDED,
			);
		}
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
		// Host post-processing runs over the presented frame (after SwapBuffers); the
		// engine is unaware of it. No-op unless a shader is selected in the toolbar.
		shaderPost?.render();
	};
	drawWorld();

	emptyEl.style.display = "none";
	setStatus(
		`${campaignLabel} · ${areaName}: ${map.actors.length} actors (${sprites} sprites) · click select/move/attack/talk`,
	);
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
	window.__grbControl = gc; // debug handle

	// --- Input through the engine's GameControl (draw-move milestone 5, decisions.md
	// 2026-11-20). The host only turns DOM events into GemRB's MouseEvent/KeyboardEvent
	// (EventMgr.h) in canvas pixels; the ported OnMouseOver/Down/Drag/Up, OnKeyPress/Release
	// and WillDraw pick, select, move, open, talk and attack. Kept host-side: the BG2 GUI
	// hotkeys (keymap.ini → GUIScript windows), the Preact action bar's spell/item target
	// clicks, and TAB as a names toggle (owner preference; GemRB shows them while held).
	const toScreen = (ev) => {
		const rect = canvas.getBoundingClientRect();
		return {
			x: Math.trunc((ev.clientX - rect.left) * (canvas.width / rect.width)),
			y: Math.trunc((ev.clientY - rect.top) * (canvas.height / rect.height)),
		};
	};
	const BUTTON = [GEM_MB.ACTION, GEM_MB.MIDDLE, GEM_MB.MENU]; // DOM button → GEM_MB_*
	const statesOf = (ev) =>
		(ev.buttons & 1 ? GEM_MB.ACTION : 0) |
		(ev.buttons & 4 ? GEM_MB.MIDDLE : 0) |
		(ev.buttons & 2 ? GEM_MB.MENU : 0);
	let pressed = 0; // buttons pressed on the canvas (drags and ups go to GameControl)
	let auxiliaryPress = null;
	let lastMouse = null;
	const mouseEvent = (ev, extra = {}) => {
		const p = toScreen(ev);
		const me = {
			x: p.x,
			y: p.y,
			button: BUTTON[ev.button] ?? 0,
			buttonStates: statesOf(ev),
			repeats: ev.detail || 1,
			// EventMgr::CreateMouseMotionEvent (EventMgr.cpp:397–399): previous − current
			deltaX: lastMouse ? lastMouse.x - p.x : 0,
			deltaY: lastMouse ? lastMouse.y - p.y : 0,
			mod: modOf(ev),
			...extra,
		};
		lastMouse = p;
		return me;
	};
	// Every input event runs through the one engine EventMgr (EventMgr.cpp:175–334):
	// WindowManager dispatches to CHU windows and the real gameWin/GameControl View;
	// the two GameControl taps observe MouseMove/KeyDown (GameControl.cpp:116–118).
	// Only events the manager reports unconsumed reach the no-HUD world fallback below.
	const engineEvent = (type, me, extra = {}) => ({
		type,
		pos: new Point(me.x, me.y),
		button: me.button,
		buttonStates: me.buttonStates,
		mod: me.mod,
		repeats: me.repeats,
		deltaX: me.deltaX ?? 0, // MouseEvent::Delta() reads these (EventMgr.h:103)
		deltaY: me.deltaY ?? 0,
		...extra,
	});
	const dispatchEngine = (e) => hudCanvas?.events.dispatchEvent(e) ?? false;
	gc.setPointerOverWorld(false);
	canvas.addEventListener(
		"pointerenter",
		(event) => {
			gc.setPointerOverWorld(true);
			if (!hudCanvas && !sdlInput) gc.onGlobalMouseMove(mouseEvent(event));
		},
		{ signal: keyboard.signal },
	);
	canvas.addEventListener(
		"pointerleave",
		() => {
			gc.setPointerOverWorld(false);
			// A pointer leaving the canvas produces a motion event at an
			// off-screen position upstream (WindowManager.cpp:444–449 clears
			// hoverWin) — the HUD tooltip must not linger over DOM windows.
			if (sdlInput) return; // SDL reports the leave as SDL_WINDOWEVENT_LEAVE
			dispatchEngine({
				type: EventType.MouseMove,
				pos: new Point(-1, -1),
				button: 0,
				buttonStates: 0,
				mod: 0,
			});
		},
		{ signal: keyboard.signal },
	);
	canvas.addEventListener(
		"mousedown",
		(ev) => {
			if (sdlInput) return; // SDL input owns the canvas (?video=sdl)
			const me = mouseEvent(ev);
			// The CHU windows hit first: a consumed press means no world action
			// (upstream EventMgr law — GameControl only sees unconsumed events).
			if (dispatchEngine(engineEvent(EventType.MouseDown, me))) {
				if (ev.button === 1) ev.preventDefault();
				return;
			}
			if (isWorldInputBlocked()) {
				ev.preventDefault();
				return;
			}
			if (!eng.canIssuePlayerCommand()) return;
			if (ev.button === 1) ev.preventDefault(); // no browser autoscroll on middle-drag
			pressed |= BUTTON[ev.button] ?? 0;
			if (me.button === GEM_MB.MENU || me.button === GEM_MB.MIDDLE) {
				auxiliaryPress = { down: me, dragging: false };
			} else {
				gc.onMouseDown(me, me.mod);
			}
		},
		{ signal: keyboard.signal },
	);
	window.addEventListener(
		"mousemove",
		(ev) => {
			if (sdlInput) return;
			const me = mouseEvent(ev);
			// The GameControl OnGlobalMouseMove tap (edge scroll) observes every move
			// inside dispatchEngine; without a HUD the host feeds it directly.
			const consumed = dispatchEngine(engineEvent(EventType.MouseMove, me));
			if (!hudCanvas) gc.onGlobalMouseMove(me);
			if (isWorldInputBlocked()) return;
			const onCanvas = ev.target === canvas;
			if (!pressed && !onCanvas) return;
			if (consumed) return; // a HUD window took the hover/drag motion
			if (auxiliaryPress) {
				const { down } = auxiliaryPress;
				if (!auxiliaryPress.dragging) {
					const dx = down.x - me.x;
					const dy = down.y - me.y;
					if (Math.hypot(dx, dy) <= 4) return;
					auxiliaryPress.dragging = true;
					// Start at the press point without the native right-press Talk action.
					gc.onMouseDown({ ...down, button: GEM_MB.MIDDLE }, down.mod);
					me.deltaX = dx;
					me.deltaY = dy;
				}
				// Host preference swaps only the drag phases of GameControl.cpp:1523–1565.
				me.buttonStates = down.button === GEM_MB.MENU ? GEM_MB.MIDDLE : GEM_MB.MENU;
				gc.onMouseDrag(me);
			} else if (pressed) gc.onMouseDrag(me);
			else gc.onMouseOver(me);
		},
		{ signal: keyboard.signal },
	);
	window.addEventListener(
		"mouseup",
		(ev) => {
			if (sdlInput) return;
			const button = BUTTON[ev.button] ?? 0;
			const me = mouseEvent(ev);
			// A press owned by a CHU window releases there; the world clears any own
			// tracking so a press that started before the window opened cannot stick.
			if (dispatchEngine(engineEvent(EventType.MouseUp, me))) {
				pressed &= ~button;
				return;
			}
			if (!(pressed & button)) return;
			pressed &= ~button;
			const press = auxiliaryPress?.down.button === button ? auxiliaryPress : null;
			if (press) auxiliaryPress = null;
			if (!eng.canIssuePlayerCommand()) {
				gc.clearMouseState();
				return;
			}
			if (press?.dragging && button === GEM_MB.MENU) {
				gc.clearMouseState(); // panning has no click-release action
				return;
			}
			if (press?.dragging) me.button = GEM_MB.MENU;
			else if (press) gc.onMouseDown(press.down, press.down.mod);
			gc.onMouseUp(me, me.mod);
		},
		{ signal: keyboard.signal },
	);
	canvas.addEventListener(
		"wheel",
		(ev) => {
			if (sdlInput) return;
			ev.preventDefault();
			// SDL's wheel convention: positive y scrolls away from the user (zoom in).
			// Each DOM event is one click, scaled by the speed (SDL20Video.cpp:919–938).
			const delta = { x: 0, y: -Math.sign(ev.deltaY) * eng.getMouseScrollSpeed() };
			// CHU scrollbars and text areas consume the wheel first
			// (Window.js:274 MouseWheel → onMouseWheelScroll chain); unconsumed
			// events keep zooming the world. The Event carries the wheel step as
			// deltaX/deltaY (MouseEvent::Delta(), EventMgr.h:103).
			if (
				dispatchEngine(
					engineEvent(EventType.MouseScroll, mouseEvent(ev), {
						deltaX: delta.x,
						deltaY: delta.y,
					}),
				)
			)
				return;
			if (isWorldInputBlocked()) return;
			gc.onMouseWheelScroll(delta);
		},
		{ passive: false, signal: keyboard.signal },
	);
	canvas.addEventListener("contextmenu", (ev) => ev.preventDefault(), { signal: keyboard.signal });
	const onGameKeyDown = (ev) => {
		if (sdlInput || ev.defaultPrevented) return;
		if (ev.target.closest?.("input, textarea, [contenteditable]")) return;
		const plain = !ev.shiftKey && !ev.ctrlKey && !ev.metaKey && !ev.altKey;
		// F1–F12 are not a host shortcut: keyEventFromDom spells them
		// GEM_FUNCTIONX(n) (SDLVideo.cpp:118) and the action bar's SetActionIcon
		// registered those as Button hotkeys (GUIScript.cpp:10563), so
		// dispatchEngine below reaches them through EventMgr (wave-15 W15-13).
		// GameControl.cpp:697 resets the row even when a HUD button has focus. The
		// CHU HUD is part of the canvas, so any non-widget Escape reaches it.
		if (ev.key === "Escape" && ev.target === canvas && !isWorldInputBlocked()) {
			const key = keyEventFromDom(ev);
			gc.dispatchEvent(key);
			ev.preventDefault();
			return;
		}
		// Keep normal keyboard navigation in the host controls. World hotkeys
		// apply on the canvas/body; Shift-Tab can always leave the canvas.
		const guiKey = ev.key.toLowerCase();
		if (ev.target.closest?.("button, select, summary")) return;
		// No world-input gate here: keymap hotkeys run through the EventMgr hotkey
		// table regardless of an open top window (EventMgr.cpp:196–213,
		// Button::HandleHotKey Button.cpp:713–722), so pressing 'j' again closes the
		// journal. The gate is for world mouse input, not for keys.
		if (ev.key === "Tab" && ev.shiftKey) return;
		const key = keyEventFromDom(ev);
		// The authored keymap takes precedence over the temporary browser shortcuts.
		if (ev.metaKey && key?.keycode === eng.quickSaveKey) return;
		if (plain && key && key.keycode === eng.quickSaveKey) {
			if (saves && !ev.repeat && !pendingLoads.size && !swapping) gc.onKeyPress(key, key.mod);
			ev.preventDefault();
			return;
		}
		// keymap.ini GUI hotkeys (GUIScript windows): rest, log and the Preact windows.
		// With the CHU HUD the authored keymap owns these keys (KeyMap → RunFunction →
		// MenuWindow.RestPress etc.), so the interim host shortcuts stand down —
		// BG2:EE binds `Quick Load=L` (GUILOAD.QuickLoadPressed), wave-15 W15-11.
		if (!hudCanvas && guiKey === "l" && plain) {
			window.dispatchEvent(new Event("grb-toggle-log"));
			ev.preventDefault();
			return;
		}
		if (!key) return;
		// EventMgr → WindowManager → focused View, then the GameControl KeyDown tap
		// (DispatchEvent: TAB/ESCAPE — GameControl.cpp:687–701) observes the key regardless.
		// With a HUD, the real gameWin/GameControl chain owns OnKeyPress; only the
		// no-HUD fallback calls it directly.
		const consumed = dispatchEngine(key);
		// SDL20Video.cpp:948–952 supplies text separately from the key event.
		// The Canvas and Pixi input path needs the same notification for GUI editors.
		const textConsumed =
			isWorldInputBlocked() &&
			key.character &&
			ev.key.length === 1 &&
			!ev.ctrlKey &&
			!ev.metaKey &&
			!ev.altKey &&
			dispatchEngine({ type: EventType.TextInput, text: ev.key, isScreen: false });
		if (!hudCanvas) gc.dispatchEvent(key);
		if (consumed || textConsumed) {
			ev.preventDefault();
			return;
		}
		// SpanSelector's numbered hotkeys (TextArea.cpp:92–99 registers a KeyDown
		// monitor when the options are numbered): digits 1–9 pick an option after
		// the window chain, so they never reach the game hotkeys.
		const selectOptions = hudCanvas?.messageArea?.selectOptions;
		if (selectOptions && plain && /^[1-9]$/.test(ev.key)) {
			selectOptions.onKeyPress(ev.key);
			ev.preventDefault();
			return;
		}
		if (!hudCanvas && gc.onKeyPress(key, key.mod)) ev.preventDefault();
	};
	const onGameKeyUp = (ev) => {
		if (sdlInput) return;
		// Releases go to the engine regardless of an open top window (GameControl's
		// KeyDown tap observes every event — GameControl.cpp:116–118), so held
		// scroll keys clear while a page is open.
		if (ev.defaultPrevented) return;
		if (ev.target.closest?.("button, input, select, textarea, summary, [contenteditable]")) return;
		const key = keyEventFromDom(ev);
		if (!key) return;
		if (!dispatchEngine(key) && !hudCanvas && gc.onKeyRelease(key, key.mod)) ev.preventDefault();
	};
	window.addEventListener("keydown", onGameKeyDown, { signal: keyboard.signal });
	window.addEventListener("keyup", onGameKeyUp, { signal: keyboard.signal });
	// Match the SDL input adapter's SDL_ResetKeyboard on focus loss.
	window.addEventListener(
		"blur",
		() => {
			pressed = 0;
			auxiliaryPress = null;
			gc.clearMouseState();
			releaseScrollKeys();
			gc.onKeyRelease({ keycode: GEM_KEY.TAB }, 0);
		},
		{ signal: keyboard.signal },
	);
	// Leaving the window stops mousemove reports (SDL behaves the same), so an
	// edge-scroll vector computed on the last move would keep panning forever.
	// Drop mouse state and the viewport vector unless a drag is still in progress.
	document.addEventListener(
		"mouseleave",
		(ev) => {
			if (ev.buttons) return;
			pressed = 0;
			auxiliaryPress = null;
			gc.vpVector.x = 0;
			gc.vpVector.y = 0;
		},
		{ signal: keyboard.signal },
	);
	// Register this boot's teardown once the frame loop is armed below.
	const teardown = () => {
		if (loopCtl) loopCtl.stopped = true; // frame() returns without re-arming
		perfEl.remove();
		// ~WindowManager (WindowManager.cpp:78–86): close all windows and free the
		// queued closed ones' video buffers, so a re-boot leaks nothing (w8 V7).
		eng.guiHooks?.windowManager?.dispose?.();
		if (worldBuf) gameVideo.destroyBuffer(worldBuf);
		if (sceneBuf) gameVideo.destroyBuffer(sceneBuf);
		worldBuf = sceneBuf = null;
		eng.cache.dispose();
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
			setStatus(`entering ${ref}…`);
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
			setStatus(
				`${campaignLabel} · ${areaName}: ${map.actors.length} actors · click select/move/attack/talk`,
			);
		} finally {
			swapping = false;
		}
	}

	// GemRB's timer gates scripts, effects and projectiles on the same tick.
	// Perf counters + 60 fps cap: rAF follows the display (120/144 Hz screens would
	// double the work), so skip callbacks arriving sooner than one 60 Hz frame.
	// Skipped callbacks neither draw nor tick the engine (the timer is wall-clock).
	const FRAME_MS = 1000 / 60;
	const perf = { last: 0, frames: 0, ticks: 0, since: 0 };
	const perfGpu = params.get("perf") === "gpu";
	let lastHUDRefresh = 0;
	const perfDetail = Boolean(params.get("perf"));
	const perfEl = document.createElement("div");
	perfEl.id = "perf";
	perfEl.setAttribute("aria-hidden", "true");
	perfEl.style.cssText =
		"position:absolute;top:4px;left:6px;z-index:50;padding:2px 6px;font:11px monospace;color:#9f9;background:rgba(0,0,0,.6);pointer-events:none";
	stage.append(perfEl);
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
	function frame(now = performance.now()) {
		if (loopCtl.stopped) return;
		if (!loopCtl.start) loopCtl.start = now;
		if (stopAfter && now - loopCtl.start >= stopAfter) {
			loopCtl.stopped = true;
			dbgLog(`stopped by ?stopAfter=${stopAfter}`, gameVideo?.getStats?.() ?? null);
			return;
		}
		requestAnimationFrame(frame);
		if (loopCtl.paused) {
			if (!loopCtl.steps) return;
			loopCtl.steps--;
		} else if (now - perf.last < FRAME_MS - 1) return; // 1ms slack for rAF jitter
		perf.last = now;
		perf.frames++;
		if (now - perf.since >= 1000) {
			const secs = (now - perf.since) / 1000;
			if (perf.since)
				perfEl.textContent = `${(perf.frames / secs).toFixed(0)} fps · ${(perf.ticks / secs).toFixed(0)} tps${
					perfDetail
						? ` | upd ${pt.upd.toFixed(1)} floor ${pt.floor.toFixed(1)} ent ${pt.ent.toFixed(1)} post ${pt.post.toFixed(1)} lbl ${pt.lbl.toFixed(1)}${perfGpu ? ` gpu ${pt.gpu.toFixed(1)}` : ""} ms · ${canvas.width}x${canvas.height}`
						: ""
				}`;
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
		// GUISAVE.py:31–93 leaves simulation pause to the underlying top window.
		// The host suspends the clock during resource loading and the save write.
		if (pendingLoads.size || swapping || manualSavePending || hudTopPage() === "load") {
			suspendClock();
			drawWorld();
			return;
		}
		resumeClock();
		const _f0 = performance.now();
		// Sync the real camera region into the engine so script MoveViewPoint centering
		// and clamping use the actual viewport size (GlobalTimer.setMoveViewPort).
		const advanced = eng.updateGameLoop();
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
const IDB_NAME = "grb-js";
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
const playImportedButton = document.getElementById("play-imported");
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
						`copying game into browser… ${p.done}/${p.total} files, ${gb(p.bytes)} of ${gb(p.totalBytes)}`,
					),
			});
			setStatus(
				`game copied into browser storage: ${r.files} files${r.skipped.length ? `, ${r.skipped.length} skipped (storage full?)` : ""} — next time use “▶ Play”`,
			);
			importButton.hidden = true;
		} catch (err) {
			// rule 12: the status bar is not the dev console — a failed copy names its cause there
			// too, or the only trace is a message the user cannot copy out of the page.
			mainLogger.error(
				"Import",
				"Copying the game into browser storage failed: {}",
				err?.message ?? err,
			);
			setStatus(`copy failed: ${err.message}`);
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
	playImportedButton.hidden = false;
	playImportedButton.textContent = "▶ Play";
	playImportedButton.title = `Play from browser copy: ${latest.label} — ${latest.files} files, ${gb(latest.bytes)}, copied ${latest.date ?? ""}`;
	playImportedButton.onclick = () =>
		boot(
			new ImportedFilesystem(latest.namespace, { encoded: true }),
			`${latest.label} (browser copy)`,
			{ imported: latest.namespace },
		).catch(reportBootFailure);
}

document.getElementById("pick").addEventListener("click", async () => {
	if (!("showDirectoryPicker" in window)) {
		setStatus("File System Access unavailable — use ?game=<url>");
		return;
	}
	try {
		const dir = await window.showDirectoryPicker({ mode: "read" });
		// best-effort persistence: the folder handle is re-pickable, but the failure is named
		await saveHandle(dir).catch((err) =>
			mainLogger.event(
				LOG_LEVEL.DEBUG,
				"Host",
				{ error: String(err?.message ?? err) },
				"folder handle not persisted",
			),
		);
		await boot(withCache(new WebFilesystem(dir), `folder:${dir.name}`), dir.name);
	} catch (err) {
		if (err?.name !== "AbortError") reportBootFailure(err);
	}
});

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
if (imported) {
	ImportedFilesystem.list()
		.then((copies) => {
			const copy = copies.find(({ namespace }) => namespace === imported);
			if (!copy) throw new Error("The selected browser copy is unavailable");
			return boot(
				new ImportedFilesystem(copy.namespace, { encoded: true }),
				`${copy.label} (browser copy)`,
				{ imported: copy.namespace },
			);
		})
		.catch(reportBootFailure);
} else if (gameUrl) {
	boot(withCache(new HttpFilesystem(gameUrl), `http:${gameUrl}`), gameUrl, { game: gameUrl }).catch(
		reportBootFailure,
	);
} else if ("indexedDB" in window) {
	// No ?game= — recover a previously picked folder so the zone dropdown's reload
	// keeps working in picked-folder mode. Permission may need a fresh user gesture.
	loadHandle()
		.then(async (handle) => {
			if (!handle) return;
			let perm = await handle.queryPermission({ mode: "read" });
			if (perm !== "granted")
				perm = await handle.requestPermission({ mode: "read" }).catch(() => "denied");
			if (perm === "granted")
				await boot(
					withCache(new WebFilesystem(handle), `folder:${handle.name}`),
					handle.name,
				).catch(reportBootFailure);
			else setStatus("picked folder needs re-opening (permission) — use Open");
		})
		.catch((err) =>
			mainLogger.event(
				LOG_LEVEL.ERROR,
				"Host",
				{ error: String(err?.message ?? err) },
				"re-opening the saved folder failed",
			),
		);
}

// Dev live-reload: scripts/server.mjs pushes an SSE "change" after each esbuild rebuild.
if (typeof __GRB_DEV__ !== "undefined" && __GRB_DEV__) {
	const es = new EventSource("/esbuild");
	es.addEventListener("change", () => location.reload());
}
