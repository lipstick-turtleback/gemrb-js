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
	ControlAction,
	composeAreaView,
	EventType,
	FogMapData,
	FogRenderer,
	GEM_ERROR,
	GEM_MB,
	GEM_OK,
	GS,
	GUIColors,
	gameplayOptionDefaults,
	getWindowPack,
	globalColorCycle,
	HCStrings,
	IE,
	IF,
	LOG_LEVEL,
	MAX_ORIENT,
	MapDebugFlags,
	mainLogger,
	markupToPlainText,
	nextDialogState,
	openContinueMessageWindow,
	openEndMessageWindow,
	PixelFormat,
	Point,
	parseBam,
	Region,
	ScriptableType,
	SLOT_ONLYINVENTORY,
	StoreType,
	setVideoDriver,
	stanceAnimRef,
	TargetMode,
	TYPE_BY_EXT,
} from "@grb/engine";

// Engine log projection (docs/engine/specs/logging.md): every engine and host
// line is a LogEvent in mainLogger; `window.__grbLog` filters categories/levels
// live (saved in localStorage) and Debug tools › Log filter is the same as a form.
// ?grbLog=<level> overrides the global level for one page load.
const logControl = createLogControl(mainLogger, {
	storage: (() => {
		try {
			return window.localStorage;
		} catch {
			return null;
		}
	})(),
	urlLevel: new URLSearchParams(location.search).get("grbLog"),
});
window.__grbLog = logControl;
mountLogPanel(document.getElementById("log-filter-rows"), logControl, mainLogger);
mountDebugDrawer();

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
	} catch {
		/* storage unavailable */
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
		} catch {
			/* storage unavailable */
		}
	};
	const set = (patch) => {
		st = { ...st, ...patch };
		apply();
	};
	toggle.addEventListener("click", () => set({ open: !st.open }));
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

import { createAudioService } from "@grb/platform-web/audio";
import { blockCache } from "@grb/platform-web/block-cache";
import { CachedFilesystem, ImportedFilesystem } from "@grb/platform-web/cache-filesystem";

// Debug handle: page-wide original-file block cache (stats.reads vs stats.fetches).
window.__grbBlockCache = blockCache;

import { createCanvasVideo } from "@grb/platform-web/canvas-video";
import { webCompression } from "@grb/platform-web/compression";
import { WebFilesystem } from "@grb/platform-web/filesystem";
import { HttpFilesystem } from "@grb/platform-web/http-filesystem";
import {
	createInputService,
	keyEventFromDom,
	modifiersFromDom as modOf,
} from "@grb/platform-web/input";
import { SaveFilesystem } from "@grb/platform-web/save-filesystem";
import { createTimeService } from "@grb/platform-web/time";
import { createVideoService } from "@grb/platform-web/video";
import { listAreaRefs } from "./area-list.js";
import { openHudCanvas, renderGuiWindow } from "./gui-window.js";
import { mountLab } from "./lab.js";
import { createLogControl, mountLogPanel } from "./log-console.js";
import { createGameLog } from "./ui/gamelog.js";
import { mountGameUI } from "./ui/gameui.jsx";
import { createWorldLabels } from "./world-labels.js";

const canvas = document.getElementById("view");
const statusEl = document.getElementById("status");
const emptyEl = document.getElementById("empty");
const video = createVideoService(canvas);
const input = createInputService(canvas);
const time = createTimeService();

const setStatus = (msg) => {
	statusEl.textContent = msg;
};

function reportBootFailure(error) {
	const message = error?.message ?? String(error);
	setStatus(`boot failed: ${message}`);
	mainLogger.event(LOG_LEVEL.ERROR, "Boot", { stack: error?.stack }, "boot failed: {}", message);
}

/** Real Web Audio playback (ACM/WAV) through the platform AudioService seam. The
 * AudioContext may start suspended until a user gesture; resume it on first input. */
const audio = createAudioService();
window.addEventListener(
	"pointerdown",
	() => {
		audio.resume?.();
	},
	{ once: true },
);

/** Every decoded ImageBitmap, so a reboot/area-change can close() them (free GPU memory). */
const liveBitmaps = new Set();
/** Drop all sprite data from the previous area/frame batch before loading a new one. */
function cleanupSprites() {
	for (const bmp of liveBitmaps) bmp.close();
	liveBitmaps.clear();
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

async function readSaveSlot(filesystem, directory) {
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
	const map = ["worldmap.wmp", "baldur.wmp"].find((name) =>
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

async function boot(gameFilesystem, label, source = {}) {
	activeKeyboard?.abort();
	const keyboard = new AbortController();
	activeKeyboard = keyboard;
	const params = new URLSearchParams(location.search);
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
	const gameClock = () => (suspendedAt ?? performance.now()) - suspendedMs;
	const suspendClock = () => {
		suspendedAt ??= performance.now();
	};
	const resumeClock = () => {
		if (suspendedAt !== null) suspendedMs += performance.now() - suspendedAt;
		suspendedAt = null;
	};
	const eng = await bootEngine({
		filesystem,
		compression: webCompression,
		config: { MultipleQuickSaves: params.get("multipleQuickSaves") === "1" },
		video,
		audio,
		input,
		time,
		getMilliseconds: gameClock,
	});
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
		} catch (error) {
			mainLogger.warning("Config", "Could not save gameplay options: {}", error.message);
		}
	};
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
		].map((s) => eng.prefetchString(s).catch(() => "")),
	);
	const gameLog = createGameLog(document.getElementById("combatlog"));
	window.addEventListener("grb-toggle-log", () => gameLog.toggle());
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
		gameLog.add({ text, name, color: speakerColor(actor), kind });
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
	const labels = createWorldLabels(document.getElementById("world-labels"));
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
	const worldInfoEl = document.getElementById("worldinfo");
	let worldInfoTimer = 0;
	const showWorldInfo = (text) => {
		worldInfoEl.textContent = text;
		worldInfoEl.style.display = "block";
		clearTimeout(worldInfoTimer);
		worldInfoTimer = setTimeout(() => {
			worldInfoEl.style.display = "none";
		}, 12000);
	};
	let showInventoryFeedback = null;
	let bottomPane = null; // the engine-drawn GUIW message pane + action bar (MessageWindow.py)
	let continuePane = null; // authored GUIW 9 dialog continue/end button (GUIWORLD.py)
	// GemRB funnels every DisplayMessage path into the "MsgSys" textarea
	// (DisplayMessage.cpp:133–138). The pane is built after boot, so buffer the
	// loading narration and flush it once the pane exists.
	const messageBuffer = [];
	const colorHex = (color) => color?.packed?.().toString(16).padStart(8, "0").toUpperCase();
	/** DisplayStringName markup (DisplayMessage.cpp:350–372): colored speaker name. */
	const speakerMarkup = (actor, text) => {
		const { name, color } = eng.guiScript?.displaymsg?.getSpeakerColor?.(actor) ?? {};
		if (!name) return `[p]${text}[/p]`;
		return `[color=${colorHex(color)}]${name} - [/color][p]${text}[/p]`;
	};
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
		if (presentation?.kind === "attack-roll") return; // the structured event supplies the log row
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
		if (!actor) showInventoryFeedback?.(plain);
	};

	// --- Dialog panel (the interim DOM GUI for the ported DialogHandler) ---
	// Events carry strRefs; the TLK reads are async, so lines/options render as
	// their strings land. Responses write the DialogChoose variable the engine
	// pump consumes (the GUIWORLD.py role).
	const dialogEl = document.getElementById("dialog");
	const dialogLines = document.getElementById("dialog-lines");
	const dialogOptions = document.getElementById("dialog-options");
	const dialogName = document.getElementById("dialog-name");
	const dialogFace = document.getElementById("dialog-face");
	let dialogToken = 0; // drops option lists that resolve after the state moved on
	const addLine = async (ev) => {
		const text = await eng.prefetchString(ev.strRef).catch(() => "");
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
		// Dialog lines reach the message window too (GemRB DisplayStringCore →
		// DisplayStringName, GSUtils.cpp:512), colored by the speaker.
		gameMessage(speakerMarkup(ev.entity, text || `#${ev.strRef}`));
		// The panel keeps the running transcript of this conversation; the newest NPC
		// line is highlighted and older ones dim.
		for (const old of dialogLines.querySelectorAll(".line.current"))
			old.classList.remove("current");
		const div = document.createElement("div");
		div.className = `line current${ev.reply ? " reply" : ""}`;
		const b = document.createElement("b");
		b.textContent = actorName(ev.entity);
		b.style.color = speakerColor(ev.entity);
		const span = document.createElement("span");
		span.textContent = text || `#${ev.strRef}`;
		div.append(b, span);
		dialogLines.append(div);
		if (!ev.reply) {
			const name = actorName(ev.entity);
			dialogName.textContent = name;
			dialogName.style.color = speakerColor(ev.entity);
			dialogFace.textContent = (name || "?").slice(0, 1);
		}
		scrollDialogToBottom();
	};
	const scrollDialogToBottom = () => {
		dialogLines.scrollTop = dialogLines.scrollHeight;
	};
	// Option rows are numbered (keys 1–9) and keep the table's order.
	const setOptions = (entries) => {
		dialogOptions.replaceChildren(
			...entries.map(({ label, onClick, kind }, i) => {
				const btn = document.createElement("button");
				btn.type = "button";
				btn.className = kind ?? "";
				const n = document.createElement("kbd");
				n.textContent = kind ? "↵" : String(i + 1);
				btn.append(n, document.createTextNode(label));
				btn.addEventListener("click", () => {
					const chosen = label;
					dialogOptions.replaceChildren();
					if (!kind) {
						const mine = document.createElement("div");
						mine.className = "line choice";
						mine.append(
							Object.assign(document.createElement("b"), { textContent: "You" }),
							Object.assign(document.createElement("span"), { textContent: chosen }),
						);
						for (const old of dialogLines.querySelectorAll(".line.current"))
							old.classList.remove("current");
						dialogLines.append(mine);
						scrollDialogToBottom();
						gameMessage(speakerMarkup(eng.game.getSelectedPCSingle?.(), chosen));
					}
					onClick();
				});
				return btn;
			}),
		);
		scrollDialogToBottom();
	};
	window.addEventListener(
		"keydown",
		(ev) => {
			if (dialogEl.style.display !== "flex" || ev.ctrlKey || ev.metaKey || ev.altKey) return;
			const btns = [...dialogOptions.querySelectorAll("button")];
			const pick =
				/^[1-9]$/.test(ev.key) && !btns[0]?.classList.contains("nav")
					? btns[Number(ev.key) - 1]
					: (ev.key === "Enter" || ev.key === " ") && btns.length === 1
						? btns[0]
						: null;
			if (!pick) return;
			ev.preventDefault();
			ev.stopPropagation();
			pick.click();
		},
		true,
	);
	// GUIWORLD.py:25–47: the dialog continue/end button (GUIW 9) sits at the
	// message window bottom; options hide it (NextDialogState), ended closes it.
	// Like upstream, it lives in the same window stack as the HUD panes.
	const showDialogButton = (kind) => {
		if (!continuePane) continuePane = hudCanvas?.openDialogButton() ?? null;
		if (!continuePane) return;
		const svc = { getString: (r) => eng.getString(r), continueDialog: () => eng.continueDialog() };
		if (kind === "end") openEndMessageWindow(continuePane, svc);
		else openContinueMessageWindow(continuePane, svc);
	};
	const hideDialogButton = () => {
		if (!continuePane) return;
		nextDialogState(continuePane, hudCanvas?.msgWin);
	};
	const closeDialogButton = () => {
		if (!continuePane) return;
		hudCanvas?.closeDialogButton();
		continuePane = null;
	};
	// Authored dialog options: selectable spans in the message window (SpanSelector).
	// Selecting a span fires TextArea Action::Select (ACTION_CUSTOM(0), TextArea.h:220)
	// — the same seam GUIWORLD.py uses for its DialogChoose write.
	const setMessageOptions = (opts) => {
		const area = hudCanvas?.messageArea;
		if (!area) return;
		area.setAction(ControlAction.CustomAction, () => eng.chooseDialogOption(area.getValue()));
		area.setSelectOptions(opts, true);
	};
	const clearMessageOptions = () => {
		const area = hudCanvas?.messageArea;
		if (!area) return;
		area.clearSelectOptions();
	};
	eng.onDialogEvent = (ev) => {
		switch (ev.type) {
			case "state":
				dialogEl.style.display = bottomPane ? "none" : "flex";
				clearMessageOptions();
				hideDialogButton();
				break;
			case "line":
				dialogEl.style.display = bottomPane ? "none" : "flex";
				addLine(ev);
				break;
			case "options": {
				hideDialogButton();
				const token = ++dialogToken;
				dialogOptions.replaceChildren();
				Promise.all(ev.options.map((opt) => eng.prefetchString(opt.strRef).catch(() => ""))).then(
					(texts) => {
						if (token !== dialogToken) return;
						if (bottomPane?.messageArea) {
							setMessageOptions(
								ev.options.map((opt, i) => ({
									value: opt.index,
									text: texts[i] || `#${opt.strRef}`,
								})),
							);
							return;
						}
						setOptions(
							ev.options.map((opt, i) => ({
								label: texts[i] || `#${opt.strRef}`,
								onClick: () => {
									mainLogger.event(
										LOG_LEVEL.MESSAGE,
										"DialogHandler",
										{ index: opt.index, strRef: opt.strRef, text: texts[i] },
										"choice #{}: {}",
										opt.index,
										texts[i],
									);
									eng.chooseDialogOption(opt.index);
								},
							})),
						);
					},
				);
				break;
			}
			case "continue":
				dialogToken++;
				dialogOptions.replaceChildren();
				clearMessageOptions();
				void showDialogButton("continue");
				break;
			case "end":
				dialogToken++;
				dialogOptions.replaceChildren();
				clearMessageOptions();
				void showDialogButton("end");
				break;
			case "clear":
				dialogToken++;
				dialogOptions.replaceChildren();
				break;
			case "ended":
				dialogToken++;
				clearMessageOptions();
				closeDialogButton();
				dialogEl.style.display = "none";
				dialogLines.replaceChildren();
				dialogOptions.replaceChildren();
				dialogName.textContent = "";
				dialogFace.textContent = "";
				break;
			case "feedback":
				eng.prefetchString(ev.constant).then((t) => {
					if (!t) return;
					logLine(t);
					gameMessage(t);
				});
				break;
			default:
				break; // verbal/separator — audio skipped, no DOM projection
		}
	};

	const saveSlot = params.get("save");
	const debugMode = !saveSlot && params.get("debug") === "1";
	const campaignLabel = saveSlot
		? "Saved campaign"
		: debugMode
			? "Debug party"
			: "New campaign · provisional fighter";
	// Game.cpp:393–431: START selects the row in STARTARE for this game mode.
	const startRow = eng.cache.peekTable("START")?.getField("NORMAL", "AREA") ?? "START_AREA";
	const startTable = eng.cache.peekTable("STARTARE");
	const startArea = startTable?.getRow(startRow)?.[0];
	let areaName;
	let savedLeader = null;
	if (saveSlot) {
		setStatus("loading saved campaign…");
		await eng.loadSavedGame(await readSaveSlot(filesystem, saveSlot));
		// Interface.cpp:864–876 enters the first selected PC's area (slot 1 as fallback).
		eng.game.consolidateParty();
		savedLeader = eng.game.getFirstSelectedPC(true);
		areaName = (savedLeader?.AreaName || eng.game.currentArea).toUpperCase();
	} else {
		if (!startArea) throw new Error("Campaign start area is missing from START/STARTARE");
		areaName = (debugMode ? params.get("area") || startArea : startArea).toUpperCase();
		// Debug area jumps still need the global NPC roster from BALDUR.GAM.
		setStatus("loading campaign and persistent characters…");
		await eng.loadCampaignTemplate();
		eng.game.setControlStatus(GS.DIALOGMASK, BitOp.NAND); // New campaigns open with the compact log.
		// Provisional protagonist (CharGen.py:20 / CharGenEnd.py:112–140).
		const startingParty = [
			eng.createPartyMember({
				classId: 2,
				level: 7,
				animId: 0x6000,
				name: "FIGHTER",
				abilities: { str: 18, strextra: 50, dex: 14, con: 16 },
			}),
			...(debugMode
				? [
						eng.createPartyMember({
							classId: 1,
							level: 7,
							animId: 0x6001,
							name: "MAGE",
							abilities: { int: 17, dex: 15, con: 12 },
						}),
						eng.createPartyMember({
							classId: 3,
							level: 7,
							animId: 0x6003,
							name: "CLERIC",
							abilities: { wis: 17, str: 14, con: 14 },
						}),
					]
				: []),
		];
		for (const pc of startingParty) {
			eng.game.joinParty(pc);
			if (!debugMode)
				eng.game.initActorPos(pc); // Game.cpp:393–431
			else pc.AreaName = ""; // preview placement happens once the chosen area is loaded
		}
		eng.game.consolidateParty(); // Interface.cpp:864–874: roster precedes map entry
		if (!debugMode) areaName = startingParty[0].AreaName.toUpperCase();
	}
	const party = eng.game.pcs;
	setStatus(`loading ${areaName}…`);

	const stage = document.getElementById("stage");
	const sizeCanvas = () => {
		canvas.width = stage.clientWidth;
		canvas.height = stage.clientHeight;
	};
	sizeCanvas();
	const gc = eng.control;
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
	gc.edgeScrollOffset = -1e7;

	// Area floor (ARE -> WED -> TIS) + searchmap through the core pipeline.
	let area = await composeAreaView({
		scheduler: eng.scheduler,
		name: areaName,
		night: !eng.game.isDay(),
		compression: webCompression,
		floor: false, // the engine draws the terrain (TileMap)
	});
	eng.cache.setSearchmap(areaName, area.searchmap);
	await eng.cache.prefetchArea(areaName);
	let map;
	if (saveSlot) {
		if (eng.gameControl.changeMap(savedLeader, true)) map = eng.game.getCurrentArea();
		// Interface.cpp:876 applies saved EE zoom after centering ChangeMap.
		gc.setScalePercent(eng.game.zoomLevel);
	} else {
		map = eng.game.getMap(areaName, true);
		gc.setScalePercent(65, true); // Closest GemRB zoom step to 1.5× on fresh area loads.
	}
	if (!map) throw new Error(`area ${areaName} not found`);

	// Zone loader: every ARE in the game key, selectable. Choosing one reloads with
	// ?area=<ref> (the host's existing area override) — a clean re-boot of that zone.
	// The game source survives the reload: ?game= stays in the query; a picked folder
	// is recovered from IndexedDB (see saveHandle/loadHandle below).
	const areasEl = document.getElementById("areas");
	const areaRefs = listAreaRefs(eng.key.resources.keys(), TYPE_BY_EXT.are);
	areasEl.replaceChildren(
		...areaRefs.map((ref) =>
			Object.assign(document.createElement("option"), { value: ref, textContent: ref }),
		),
	);
	areasEl.value = areaName;
	areasEl.disabled = false;
	areasEl.onchange = () => {
		const url = new URL(location.href);
		url.searchParams.delete("save");
		url.searchParams.set("debug", "1");
		url.searchParams.set("area", areasEl.value);
		location.assign(url.toString());
	};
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
	campaignButton.hidden = !debugMode && !saveSlot;
	campaignButton.onclick = () => {
		const url = new URL(location.href);
		url.searchParams.delete("debug");
		url.searchParams.delete("area");
		url.searchParams.delete("save");
		location.assign(url.toString());
	};
	// Creature display names live in the TLK (CRE long/short strrefs); prefetch
	// them so the sync getName seam resolves (combat log, dialog panel, tooltips).
	await Promise.all(
		map.actors.flatMap((a) =>
			[a.creLongStrRef, a.creShortStrRef]
				.filter((s) => typeof s === "number" && s >= 0)
				.map((s) => eng.prefetchString(s).catch(() => "")),
		),
	);

	// --- Viewport rendering (GemRB GameControl::DrawSelf -> Map::DrawMap(viewport)) ---
	// The engine draws terrain, actors and effects; the host keeps the camera.
	/** The area's size in world pixels: its tile grid (TileMap::GetMapSize). */
	const areaSize = () => ({
		w: (map.tileMap?.XCellCount ?? 0) * 64,
		h: (map.tileMap?.YCellCount ?? 0) * 64,
	});
	const ctx = canvas.getContext("2d");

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
	const gameVideo = createCanvasVideo(canvas);
	window.__grbVideo = gameVideo; // debug handle
	// No display push: upstream keeps the display as the render target and SwapBuffers
	// composites only the pushed buffers onto it (SDL20Video.cpp:293–313).
	setVideoDriver(gameVideo); // Interface.cpp:1086 — the engine-wide VideoDriver
	const fogRenderer = new FogRenderer(false, {
		videoDriver: gameVideo,
		getFactoryResource: (ref) => eng.cache.peekBamFactory(ref),
	});
	if (!fogRenderer.fogSprites?.length)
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
	if (!saveSlot) {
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

	// Container loot window (ui/gameui.jsx LootWin): click a container to view/take items.
	// The host owns the take logic; the Preact window only projects `lootOpen`.
	let lootOpen = null;
	const renderLoot = (o) => {
		gameUI.showLoot({
			title: o.name,
			actor: lootOpen?.actor?.getName?.(-1) || lootOpen?.actor?.getScriptName?.() || "party",
			items: o.items,
			canTake: () => Boolean(lootOpen && eng.canAccessContainer(lootOpen.actor, o.container)),
			onTake: (idx) => takeItem(o, idx),
			onTakeAll: () => {
				while (lootOpen?.obj.items.length && takeItem(lootOpen.obj, 0)) {}
			},
			onClose: closeLoot,
		});
	};
	const closeLoot = () => {
		if (!lootOpen) return;
		lootOpen = null;
		gameUI.hideLoot();
		eng.closeContainer();
	};
	// GameControl::OnMouseUp closes the open container (Interface::CloseCurrentContainer).
	// Only the DOM LootWin needs this host bookkeeping; the authored window is
	// closed by Container.py's CloseContainerWindow from the GUI-behaviour loop.
	eng.onContainerClose = () => {
		if (!lootOpen) return;
		lootOpen = null;
		gameUI.hideLoot();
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
		mainLogger.debug("GUI", "loot: DOM LootWin fallback for {}", obj.name);
		obj.items = pileItems(container);
		lootOpen = { obj, actor };
		renderLoot(obj);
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
		if (lootOpen?.obj === o) renderLoot(o);
		setStatus(
			result === ASI.SUCCESS
				? `${target?.scriptName ?? "party"} took ${entry.resref}`
				: "Inventory full",
		);
		return result === ASI.SUCCESS;
	};

	const sprites = map.actors.length; // engine CharAnimations load on first draw

	// Game UI (Preact, ui/gameui.jsx): left menu, party roster, inventory / character /
	// spells / barter windows over the canvas. Pure projection of engine state.
	const gameUI = mountGameUI(document.getElementById("gameui"), {
		eng,
		compression: webCompression,
	});
	// The Preact action bar plays the GUIScripts' part (ActionsWindow.py): a spell button
	// calls GemRB.SpellCast with the spellbook type and its spell info index, an item
	// button GemRB.UseItem with its slot and first ability. Self/no-target uses happen at
	// once; the rest arm GameControl's cast target mode, and the next map click casts.
	gameUI.onCast = (caster, ref, type = -1) => {
		const book = caster.spellbook;
		book.clearSpellInfo(); // GemRB.SpellCast(pc, -1, 0): reinit the spell list
		const want = ref.toUpperCase();
		for (let t = 0; t < book.getTypes(); t++) {
			if (type >= 0 && t !== type) continue;
			for (let i = 0; ; i++) {
				const seh = book.getSpellInfo(1 << t, i);
				if (!seh) break;
				if (seh.spellName.toUpperCase() !== want) continue;
				if (eng.spellCast(caster, 1 << t, i)) setStatus(`Casting ${ref}`);
				return;
			}
		}
	};
	gameUI.onUseItem = (pc, ref) => {
		const want = ref.toUpperCase();
		const L = eng.slotLayout();
		const slot = [...L.quick, ...L.backpack].find((i) => {
			const it = pc.inventory.getSlotItem(i);
			return it?.ItemResRef?.toUpperCase() === want && it.Usages?.[0] > 0;
		});
		if (slot !== undefined) {
			const header = pc.PCStats?.getHeaderForSlot(slot);
			if (eng.useItem(pc, slot, header >= 0 && header !== 0xffff ? header : 0)) {
				setStatus(`Using ${ref}`);
			}
		}
	};
	// The armed spell or item is GameControl's cast target mode (SetupCasting/SetupItemUse).
	gameUI.getArmed = () => {
		if (gc.getTargetMode() !== TargetMode.Cast) return null;
		if (gc.spellOrItem >= 0) return gc.spellName || null;
		const caster = gc.getMainSelectedActor();
		return caster?.inventory.getSlotItem(gc.spellSlot)?.ItemResRef?.toUpperCase() ?? null;
	};
	gameUI.onCancel = () => gc.resetTargetMode();

	// Party control (demo until a real GAM/char-gen party loads): click a creature to select
	// it, shift-click to add, left-drag to box-select; selected creatures become controllable
	// Game.cpp:575–640 owns selection; InParty is the stable one-based party slot.
	const selected = eng.game.selected;
	const setSelection = (actors) => {
		eng.game.selectActor(null, false);
		for (const a of actors) if (eng.game.pcs.includes(a)) eng.game.selectActor(a, true);
	};
	if (!saveSlot) setSelection(party); // saved selection is already restored by GAM

	// One viewport frame: floor source-rect blit + culled actors under the camera transform.
	// GUICommonWindows.CreateTopWinLoader: authored top windows pause the game while open.
	let guiPreview = null;
	let guiActiveKey = null;
	let guiLoading = null;
	const topWindowPacks = {
		inventory: "GUIINV",
		record: "GUIREC",
		options: "GUIOPT",
		store: "GUISTORE",
	};
	const isTopWindow = (key) => Object.hasOwn(topWindowPacks, key);
	const usesPartySelection = (key) => key === "inventory" || key === "record" || key === "store";
	const releaseScrollKeys = () => {
		gc.scrollKeysDown = 0;
		gc.scrollKeysActive = 0;
		gc.applyKeyScrolling();
	};
	const toggleGuiWindow = async (key, chu, win, actions = {}) => {
		if (guiLoading || (isTopWindow(key) && guiPreview?.hasModal())) return;
		if (guiActiveKey === key && !actions.beforeReplace) {
			guiPreview.close();
			return;
		}
		const topWindow = isTopWindow(key);
		const selectedPC = usesPartySelection(guiActiveKey)
			? eng.game.getSelectedPCSingle()
			: eng.game.getFirstSelectedPC(true);
		const pc = actions.pc ?? selectedPC;
		if (
			topWindow &&
			((key !== "store" && !eng.canIssuePlayerCommand()) || (usesPartySelection(key) && !pc))
		) {
			mainLogger.event(
				LOG_LEVEL.MESSAGE,
				"GUI",
				{ chu },
				"Window cannot open in the current game state",
			);
			return;
		}
		if (usesPartySelection(key)) eng.game.selectPCSingle(pc.InParty);
		const returnFocus = document.activeElement?.closest(".rail button, .chu-hud button") ?? canvas;
		let wasPaused = false;
		guiLoading = key;
		try {
			if ((key === "load" || key === "save") && saves) await saves.refresh();
			const preview = await renderGuiWindow(eng, chu, win, {
				pc,
				IE,
				...actions,
				onOpenBag: (ref, actor) => void openAuthoredStore(ref, actor, true),
				onClose(overlay) {
					if (guiPreview?.overlay !== overlay) return;
					guiPreview = null;
					guiActiveKey = null;
					showInventoryFeedback = null;
					if (topWindow) {
						stage.classList.remove("chu-top-window-open");
						eng.setPause(wasPaused, { forced: true, quiet: true });
					}
					(key === "save" ? saveButton : key === "load" ? loadButton : returnFocus).focus({
						preventScroll: true,
					});
					actions.afterClose?.();
				},
			});
			if (!preview) {
				if (topWindow) setStatus(`Could not open ${key}`);
				return;
			}
			if (actions.isCurrent && !actions.isCurrent()) {
				preview.close();
				return;
			}
			actions.beforeReplace?.();
			guiPreview?.close();
			guiPreview = preview;
			guiActiveKey = key;
			showInventoryFeedback = key === "inventory" ? preview.showFeedback : null;
			if (topWindow) {
				wasPaused = eng.isPaused();
				eng.setPause(true, { forced: true, quiet: true });
				gc.clearMouseState();
				closeLoot();
				stage.classList.add("chu-top-window-open");
			}
			preview.attach(stage);
			releaseScrollKeys();
			preview.overlay.focus({ preventScroll: true });
			return true;
		} catch (e) {
			setStatus(`Could not open the ${key} window`);
			mainLogger.event(
				LOG_LEVEL.WARNING,
				"Window",
				{ chu, window: win },
				"GUI window render failed: {}",
				e?.message,
			);
		} finally {
			guiLoading = null;
		}
	};
	const openTopWindow = (key) =>
		toggleGuiWindow(key, topWindowPacks[key], 2, {
			// Records level-up crosses to the engine levelUp seam pending the authored
			// LevelUp window (GUIREC.py:46); refresh the pane afterwards.
			onLevelUp:
				key === "record"
					? (pc) => {
							void eng.levelUp(pc).then(() => guiPreview?.selectPC(pc));
						}
					: undefined,
			// Records export (GUIRECCommon.py:116–145): write a .chr through the save overlay.
			saveCharacter:
				key === "record" && saves
					? (pc, name) => {
							const bytes = eng.exportCharacterBytes(pc);
							void saves
								.commitNow(() => {
									saves.writeFileSync(`characters/${name}.chr`, bytes);
									return GEM_OK;
								})
								.then((result) =>
									mainLogger.event(
										result === GEM_OK ? LOG_LEVEL.MESSAGE : LOG_LEVEL.WARNING,
										"SaveGame",
										{ name },
										result === GEM_OK ? "Exported character {}" : "Could not export character {}",
										name,
									),
								);
						}
					: undefined,
			listCharacters:
				key === "record"
					? () => {
							try {
								return filesystem
									.listSync("characters")
									.filter((n) => n.toLowerCase().endsWith(".chr"))
									.map((n) => n.slice(0, -4));
							} catch {
								return [];
							}
						}
					: undefined,
			options:
				key === "options"
					? {
							onLoad: () => loadButton.click(),
							onSave: saves ? () => saveButton.click() : null,
							// QuitGame (GUIOPT.py:275–284): return to the boot/start screen.
							onQuit: () => window.location.assign(window.location.pathname),
							getOption: getGameplayOption,
							setOption: (name, value) => eng.setGameplayOption(name, value),
							isDifficultyLocked: () =>
								eng.game.hofMode || eng.dictionary.get("Nightmare Mode") === 1,
							saveConfig: saveGameplayConfig,
						}
					: null,
		});
	let storeRequest = 0;
	let closeStoreFromEngine = false;
	let legacyStoreRef = "";
	const openLegacyStore = (ref, actor, tab) => {
		legacyStoreRef = ref;
		gameUI.openStore(ref, actor, tab);
	};
	async function openAuthoredStore(ref, actor, fromInventory = false, tab = "buy", switching) {
		const request = ++storeRequest;
		const isCurrent = () => request === storeRequest;
		try {
			const session = switching?.session ?? (await eng.openStoreSession(ref));
			if (!isCurrent()) return;
			if (!session) throw new Error("Store data is unavailable");
			if (!session.store.isBag() && session.store.Type !== StoreType.Store) {
				openLegacyStore(
					ref,
					actor,
					{ [StoreType.Inn]: "rooms", [StoreType.Tavern]: "drinks", [StoreType.Temple]: "cures" }[
						session.store.Type
					],
				);
				return;
			}
			let handoff = false;
			const opened = await toggleGuiWindow("store", "GUISTORE", tab === "steal" ? 6 : 2, {
				pc: actor,
				isCurrent,
				beforeReplace: switching?.handoff,
				store: {
					session,
					openService(service) {
						const pc = eng.game.getSelectedPCSingle();
						if (service === "buy" || service === "steal") {
							void openAuthoredStore(ref, pc, fromInventory, service, {
								session,
								handoff: () => {
									handoff = true;
								},
							});
						} else {
							handoff = true;
							guiPreview.close();
							openLegacyStore(ref, pc, service);
						}
					},
				},
				afterClose() {
					if (handoff || closeStoreFromEngine) return;
					eng.leaveStore(ref);
					if (fromInventory && !guiLoading) void openTopWindow("inventory");
				},
			});
			if (opened) {
				gameUI.closeStore();
				legacyStoreRef = "";
			} else if (isCurrent() && guiActiveKey !== "store") {
				openLegacyStore(ref, actor, tab);
			}
		} catch (error) {
			mainLogger.event(
				LOG_LEVEL.WARNING,
				"Store",
				{ ref },
				"Could not open store: {}",
				error.message,
			);
			if (isCurrent()) {
				setStatus(`Could not open ${ref}`);
				if (fromInventory) void openTopWindow("inventory");
			}
		}
	}
	eng.onStoreOpen = (ref) => void openAuthoredStore(ref); // StartStore / EF_OPENSTORE
	eng.onStoreClose = () => {
		storeRequest++;
		closeStoreFromEngine = true;
		try {
			if (guiActiveKey === "store") guiPreview.close();
			gameUI.closeStore();
			legacyStoreRef = "";
		} finally {
			closeStoreFromEngine = false;
		}
	};
	gameUI.onRequestStore = (ref) => void openAuthoredStore(ref);
	gameUI.onCloseStore = () => {
		if (!legacyStoreRef) return;
		const ref = legacyStoreRef;
		legacyStoreRef = "";
		eng.leaveStore(ref);
	};
	gameUI.isAuthoredWindowOpen = (id) =>
		id === "character" ? guiActiveKey === "record" : guiActiveKey === id;
	gameUI.getWindowPC = () => usesPartySelection(guiActiveKey) && eng.game.getSelectedPCSingle();
	gameUI.onToggle = (id) => {
		if (guiActiveKey === "store") return true;
		if (id === "inventory" || id === "character" || id === "options") {
			void openTopWindow(id === "character" ? "record" : id);
			return true;
		}
		return isTopWindow(guiActiveKey);
	};
	gameUI.onPickPC = (actor) => {
		if (guiPreview?.hasModal()) return true;
		if (!isTopWindow(guiActiveKey)) return false;
		if (!usesPartySelection(guiActiveKey)) return true;
		if (!guiPreview.giveItem(actor)) guiPreview.selectPC(actor);
		guiPreview.overlay.focus({ preventScroll: true });
		return true;
	};
	const isWorldInputBlocked = () => isTopWindow(guiActiveKey) || guiPreview?.hasModal();
	// r1019: OptionsWin + PortraitWin are engine-drawn on the game canvas
	// through one WindowManager + EventMgr (openHudCanvas); the bottom panel
	// (12 + modal 3, MessageWindow.py:22–47) stays the DOM mirror until its round.
	let hudCanvas = null;
	const menuActions = {
		game() {
			guiPreview?.close();
			gameUI.close?.("spells");
			canvas.focus({ preventScroll: true });
		},
		inventory: () => openTopWindow("inventory"),
		record: () => openTopWindow("record"),
		options: () => openTopWindow("options"),
		wizard: () => gameUI.openSpells?.(1),
		priest: () => gameUI.openSpells?.(0),
		pause: () => eng.setPause(!eng.isPaused(), { forced: true }),
		rest() {
			guiPreview?.close();
			void eng.restParty();
		},
	};
	const canUseHUD = () => eng.canIssuePlayerCommand() && !guiPreview?.hasModal();
	const invokeMenuAction = (action) => {
		if (!canUseHUD() || (guiActiveKey === "store" && action !== "game")) {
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
		if (action === "wizard" || action === "priest") guiPreview?.close();
		if (action !== "pause" || !guiPreview) void menuActions[action]?.();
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
		if (gameUI.onPickPC(pc)) return;
		if (gc.getTargetMode() !== TargetMode.None) gc.performActionOn(pc);
		else if (toggle) eng.game.selectActor(pc, !selected.includes(pc));
		else gc.selectActor(pc.InParty);
	};
	const hud = {
		actions: new Set(Object.keys(menuActions)),
		invoke: invokeMenuAction,
		getActive: () => guiActiveKey,
		getSingleSelection: () => gameUI.getWindowPC(),
		getTarget: () => gc.overMe,
		locatePortrait: (actor) => gc.setLastActor(actor),
		pick: usePortrait,
		openInventory(pc) {
			if (!pc || !canUseHUD() || guiActiveKey === "store") return;
			if (guiActiveKey === "inventory") {
				guiPreview.selectPC(pc);
				return;
			}
			eng.game.selectActor(pc, true, 1 /* SELECT_REPLACE */);
			void toggleGuiWindow("inventory", topWindowPacks.inventory, 2, { pc });
		},
		selectAll() {
			if (!isWorldInputBlocked() && canUseHUD()) eng.game.selectActor(null, true);
		},
		swapPortraits(from, to) {
			if (!isWorldInputBlocked() && canUseHUD()) eng.game.swapPCs(from, to);
		},
		// GUICommonWindows.CloseTopWindow (GUICommonWindows.py:130–135): the focused
		// top window closes; the G keymap row and the Escape path share it.
		closeTop() {
			if (!guiActiveKey) {
				mainLogger.event(LOG_LEVEL.DEBUG, "GUI", {}, "CloseTopWindow: no top window is open");
				return;
			}
			guiPreview?.close?.();
		},
	};
	eng.guiHooks.updateActionBar = () => bottomPane?.refresh();
	// MessageWindow.py:22–63 loads the window pack chosen by
	// GUICommon.GetWindowPack (GUICommon.py:21–71) from the screen size and
	// resource presence. In GemRB the size is SV_WIDTH/SV_HEIGHT = the video
	// mode; our port seam is the stage's CSS pixels (docs/engine/decisions.md).
	void (async () => {
		const pack = getWindowPack({
			width: stage.clientWidth,
			height: stage.clientHeight,
			isAnyEE: eng.isEE, // GameCheck.IsAnyEE (GameCheck.py), boot-derived
			// GemRB.HasResource("GUIW##", RES_CHU, 1) → GameData::exists
			// silent (ResourceManager.cpp:120–163).
			hasChu: (name) => eng.gameData.exists(name, TYPE_BY_EXT.chu, true),
		});
		hudCanvas = await openHudCanvas(eng, pack, {
			hud,
			// GameControl (GameControl.cpp:116–118) registers its MouseMove/KeyDown
			// event taps on the HUD's EventMgr; the host feeds the rest of its
			// handlers only when the window manager reports an event unconsumed.
			gameControl: gc,
			// WindowManager::ScreenSize() (WindowManager.h:141) anchors
			// Window::SetPosition (Window.cpp:262–280).
			getScreenSize: () => ({ w: canvas.width, h: canvas.height }),
			// MessageWindow.py:22–47 — the authored bottom pane (12) and action bar
			// (3) are part of the same window stack; NOT_DLG gates the bar.
			bottom: {
				canUseActions: () => eng.canIssuePlayerCommand() && !isWorldInputBlocked(),
				onPaneChange: () => hudCanvas?.refresh(),
				playSound: () => {}, // audio is a skipped no-op seam (boot-plan)
			},
		});
		if (!hudCanvas) {
			mainLogger.warning("GUI", `Could not load authored HUD windows from ${pack}`);
			return;
		}
		stage.classList.add("has-chu-hud");
		window.__grbHud = hudCanvas; // debug handle
		if (hudCanvas.msgWin) {
			bottomPane = hudCanvas;
			for (const markup of messageBuffer) hudCanvas.appendMessage(markup);
			messageBuffer.length = 0;
			// The authored message pane is the game log now; close the interim drawer.
			if (gameLog.isOpen()) gameLog.toggle();
		} else {
			mainLogger.warning("GUI", `Could not load authored bottom panel from ${pack}`);
		}
	})().catch((error) =>
		mainLogger.warning("GUI", "Could not open authored HUD: {}", error.message),
	);
	stage.addEventListener(
		"pointerdown",
		(event) => {
			if (!guiPreview?.hasModal() || guiPreview.overlay.contains(event.target)) return;
			event.preventDefault();
			event.stopPropagation();
		},
		{ capture: true },
	);
	// WindowManager::GetScreenshotPreview (WindowManager.cpp:734–762) captures the
	// game window alone at one fifth the original dimensions.
	const screenshotPreview = () => {
		const { width, height } = canvas;
		if (width < 5 || height < 5) throw new Error("The game viewport is too small");
		const { data } = ctx.getImageData(0, 0, width, height);
		const shot = gameVideo.createSprite(
			new Region(0, 0, width, height),
			new Uint8Array(data.buffer, data.byteOffset, data.byteLength),
			PixelFormat.rgba32Bit(),
		);
		return gameVideo.spriteScaleDown(shot, 5);
	};
	saveButton.disabled = !saves;
	saveButton.title = saves ? "Save into browser storage" : saveUnavailable;
	let manualSavePending = false;
	const saveOperation = async (write, success, failure) => {
		if (manualSavePending || guiLoading || saveButton.onclick !== openSaveMenu) {
			mainLogger.event(
				LOG_LEVEL.WARNING,
				"SaveGame",
				{ manualSavePending, guiLoading, attached: saveButton.onclick === openSaveMenu },
				"Save request ignored: {}",
				manualSavePending
					? "another save is in progress"
					: guiLoading
						? `the ${guiLoading} window is loading`
						: "this game is no longer active",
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
			if (saveButton.onclick === openSaveMenu) setStatus(result === GEM_OK ? success : failure);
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
			if (saveButton.onclick === openSaveMenu) setStatus(`${failure} (${error.message})`);
			return false;
		} finally {
			manualSavePending = false;
			if (saveButton.onclick === openSaveMenu) {
				saveButton.disabled = false;
				loadButton.disabled = false;
			}
		}
	};
	const openSaveMenu = () => {
		if (guiLoading) return;
		if (guiActiveKey === "save") {
			guiPreview.close();
			return;
		}
		if (pendingLoads.size || swapping) {
			setStatus("Wait for the area to finish loading");
			return;
		}
		let preview;
		try {
			preview = screenshotPreview();
		} catch (error) {
			setStatus(error.message);
			return;
		}
		void toggleGuiWindow("save", "GUISAVE", 0, {
			preview,
			onSave: (slot, name, preview) =>
				saveOperation(
					() => eng.saveGame(name, slot, preview, { displaySuccess: false }),
					`Saved "${name}" in browser storage`,
					"The game could not be saved",
				),
			onDelete: (slot) =>
				saveOperation(
					() => (eng.deleteSaveGame(slot) ? GEM_OK : GEM_ERROR),
					`Deleted "${slot.getName()}"`,
					"The save could not be deleted",
				),
		});
	};
	if (saves) {
		saveButton.onclick = openSaveMenu;
		eng.onSaveRequested = (write, kind) => {
			if (saveButton.onclick !== openSaveMenu) return;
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
					if (result === GEM_OK && saveButton.onclick === openSaveMenu)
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
					if (saveButton.onclick === openSaveMenu) setStatus(`Autosave failed: ${error.message}`);
				});
		};
	}
	loadButton.disabled = false;
	loadButton.onclick = () =>
		toggleGuiWindow("load", "GUILOAD", 0, {
			async onLoad(slot) {
				mainLogger.message("SaveGame", "Loading '{}' from {}", slot.getName(), slot.getPath());
				await saves?.whenIdle();
				const url = new URL(location.href);
				for (const key of ["area", "debug", "game", "imported"]) url.searchParams.delete(key);
				for (const [key, value] of Object.entries(source)) url.searchParams.set(key, value);
				url.searchParams.set("save", slot.getPath());
				location.assign(url.toString());
			},
		});
	const highlightCreaturesEl = document.getElementById("highlight-creatures");
	// Actor::Draw gates (Actor.cpp:8670–8708): not IF_VISIBLE or IE_AVATARREMOVAL ⇒ not drawn at all;
	// otherwise alpha = 255 − IE_TRANSLUCENT, with invisible enemies fully hidden (trans 255) and
	// the BLUR state forcing 160. Returns 0..1 (0 = skip). Cutscene helpers like AR0602's
	// "m05pcspy" (invisible, translucent 184) are meant to be near-invisible.
	const actorAlpha = (a) => {
		if (!(a.InternalFlags & IF.VISIBLE) || a.getStat(IE.IE_AVATARREMOVAL)) return 0;
		let trans = Math.min(a.getStat(IE.IE_TRANSLUCENT), 255);
		const st = a.getStat(IE.IE_STATE_ID);
		if (a.getStat(IE.IE_EA) > IE.EA_GOODCUTOFF && st & IE.STATE_INVISIBLE) trans = 255;
		else if (st & IE.STATE_BLUR) trans = 160;
		return (255 - trans) / 255;
	};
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
	// WindowManager.cpp:499–528 draws the engine-selected sprite at the mouse
	// hotspot in screen space, above the world and game windows.
	const cursorCanvas = document.createElement("canvas");
	cursorCanvas.className = "game-cursor";
	cursorCanvas.hidden = true;
	cursorCanvas.setAttribute("aria-hidden", "true");
	const cursorVideo = createCanvasVideo(cursorCanvas);
	stage.appendChild(cursorCanvas);
	let pointer = null;
	let lastCursorSprite = null;
	let lastCursorGrey = false;
	const updatePointer = (event) => {
		if (event.pointerType === "touch") return;
		pointer = { x: event.clientX, y: event.clientY, down: event.buttons !== 0 };
	};
	for (const type of ["pointermove", "pointerdown", "pointerup"]) {
		stage.addEventListener(type, updatePointer, { capture: true, signal: keyboard.signal });
	}
	const leavePointer = () => {
		pointer = null;
	};
	stage.addEventListener("pointerleave", leavePointer, { signal: keyboard.signal });
	window.addEventListener("blur", leavePointer, { signal: keyboard.signal });
	keyboard.signal.addEventListener("abort", () => cursorCanvas.remove(), { once: true });
	const drawCursor = () => {
		const target = pointer && document.elementFromPoint(pointer.x, pointer.y);
		const pane = target?.closest(".chu-preview");
		const surface =
			target === canvas
				? "world"
				: pane?.matches(".chu-hud-party")
					? "portrait"
					: pane
						? "gui"
						: null;
		const state = surface && eng.getGameCursor(surface, pointer.down);
		const sprite = state?.sprite;
		stage.classList.toggle("has-game-cursor", Boolean(sprite || state?.hidden));
		cursorCanvas.hidden = !sprite;
		if (!sprite) return;
		const frame = sprite.Frame;
		if (sprite !== lastCursorSprite || state.grey !== lastCursorGrey) {
			cursorCanvas.width = frame.w;
			cursorCanvas.height = frame.h;
			cursorVideo.blitSprite(
				sprite,
				frame.origin,
				null,
				state.grey ? BlitFlags.GREY : BlitFlags.NONE,
			);
			lastCursorSprite = sprite;
			lastCursorGrey = state.grey;
		}
		const rect = stage.getBoundingClientRect();
		cursorCanvas.style.transform = `translate(${pointer.x - rect.left - frame.x}px, ${pointer.y - rect.top - frame.y}px)`;
	};
	const drawWorld = () => {
		const _t0 = performance.now();
		// GameControl::WillDraw (GameControl.cpp:406–463): cursor, scrolling, rect highlight.
		if (eng.game.getCurrentArea() === map) gc.willDraw();
		drawCursor();
		const sw = canvas.width / view.zoom;
		const sh = canvas.height / view.zoom;
		const vx = Math.floor(view.x);
		const vy = Math.floor(view.y);
		const vw = Math.ceil(sw) + 1;
		const vh = Math.ceil(sh) + 1;
		// A zero-sized stage (hidden/collapsed pane, mid-resize) has nothing to draw.
		if (vw <= 1 || vh <= 1) {
			labels.render([]);
			return;
		}
		if (!worldBuf || worldBuf.size().w !== vw || worldBuf.size().h !== vh) {
			if (worldBuf) gameVideo.destroyBuffer(worldBuf);
			worldBuf = gameVideo.createBuffer(new Region(0, 0, vw, vh), BufferFormat.DISPLAY);
		}
		worldBuf.ctx.fillStyle = "#000";
		worldBuf.ctx.fillRect(0, 0, vw, vh);
		gameVideo.pushDrawingBuffer(worldBuf);
		gameVideo.setScreenClip(new Region(0, 0, vw, vh));
		// GameControl::DrawSelf (GameControl.cpp:577–592): outline passes, then the map.
		// "Highlight objects" is GemRB's Alt key: DEBUG_SHOW_CONTAINERS | DEBUG_SHOW_DOORS.
		// Selectable::SetOver is the engine's (OnMouseOver's last actor, WillDraw's selection
		// rect); "Highlight creatures" marks every living creature as if hovered (host
		// convenience).
		const hoveredActor = gc.getLastActor();
		const hlAll = highlightCreaturesEl?.checked;
		for (const a of map.actors) {
			a.Over =
				a === hoveredActor ||
				gc.highlighted.includes(a) ||
				Boolean(hlAll && !(a.getStat(IE.IE_STATE_ID) & IE.STATE_DEAD));
		}
		eng.gameControl.outlineInfoPoints();
		eng.gameControl.outlineDoors();
		eng.gameControl.outlineContainers();
		let dflags = highlightEl?.checked
			? MapDebugFlags.SHOW_CONTAINERS | MapDebugFlags.SHOW_DOORS
			: 0;
		if (params.get("nofog"))
			dflags |= MapDebugFlags.SHOW_FOG_UNEXPLORED | MapDebugFlags.SHOW_FOG_INVISIBLE;
		map.services.getDebugFlags = () => dflags;
		map.drawMap(new Region(vx, vy, vw, vh), fogRenderer, dflags);
		gameVideo.setScreenClip(null);
		gameVideo.popDrawingBuffer();
		const _t1 = performance.now();
		// The zoomed world raster becomes the bottom of the Video buffer stack.
		// SwapBuffers then composites it below the pushed GUI window buffers
		// (Interface.cpp:1061–1066 → WindowManager::DrawWindows + SwapBuffers).
		if (!sceneBuf || sceneBuf.size().w !== canvas.width || sceneBuf.size().h !== canvas.height) {
			if (sceneBuf) gameVideo.destroyBuffer(sceneBuf);
			sceneBuf = gameVideo.createBuffer(
				new Region(0, 0, canvas.width, canvas.height),
				BufferFormat.DISPLAY,
			);
		}
		const sctx = sceneBuf.ctx;
		sctx.setTransform(1, 0, 0, 1, 0, 0);
		sctx.globalAlpha = 1;
		sctx.globalCompositeOperation = "source-over";
		sctx.fillStyle = "#000";
		sctx.fillRect(0, 0, canvas.width, canvas.height);
		sctx.imageSmoothingEnabled = false;
		sctx.drawImage(
			worldBuf.canvas,
			0,
			0,
			vw,
			vh,
			(vx - view.x) * view.zoom,
			(vy - view.y) * view.zoom,
			vw * view.zoom,
			vh * view.zoom,
		);
		const _t3 = performance.now();
		const _t4 = performance.now();
		const worldLabels = [];
		map.drawOverheadText((owner, msg, anchor) => {
			const actor = owner.Type === ScriptableType.ST_ACTOR;
			if (guiActiveKey || (actor && actorAlpha(owner) <= 0)) return true;
			if (!owner.InParty && !params.get("nofog") && map.visibleBitmap && !map.isVisible(owner.Pos))
				return true;
			const colorKind = actor
				? GUIColors.FLOAT_TXT_ACTOR
				: owner.Type === ScriptableType.ST_TRIGGER
					? GUIColors.FLOAT_TXT_INFO
					: GUIColors.FLOAT_TXT_OTHER;
			const color =
				msg.color.r || msg.color.g || msg.color.b
					? msg.color
					: eng.guiScript.displaymsg.getColor(colorKind);
			worldLabels.push({
				msg,
				x: (anchor.x - view.x) * view.zoom,
				y: (anchor.y - view.y) * view.zoom,
				text: markupToPlainText(msg.text),
				color: `#${colorHex(color)}`,
				background: eng.isEE,
			});
			return true;
		});
		const _t5a = performance.now();
		labels.render(worldLabels);
		const _t5 = performance.now();
		ema("floor", _t1 - _t0);
		ema("ent", _t3 - _t1);
		ema("post", _t4 - _t3);
		ema("lbl", _t5 - _t5a);
		if (isWorldInputBlocked()) {
			sctx.fillStyle = "#0008";
			sctx.fillRect(0, 0, canvas.width, canvas.height);
		}
		// Scripted fade-to/from-black (GlobalTimer.doFadeStep writes fadeColor.a).
		const fadeA = eng.timer?.services?.windowManager?.fadeColor?.a ?? 0;
		if (guiPreview && guiActiveKey !== "load")
			guiPreview.overlay.style.opacity = String(1 - Math.min(1, fadeA / 255));
		if (fadeA > 0) {
			sctx.fillStyle = `rgba(0,0,0,${Math.min(1, fadeA / 255)})`;
			sctx.fillRect(0, 0, canvas.width, canvas.height);
		}
		// GameControl::DrawSelf's selection rectangle (GameControl.cpp:597–600).
		if (gc.isSelectionRect) {
			const r = gc.selectionRect();
			sctx.strokeStyle = "#40ff40";
			sctx.lineWidth = 1;
			sctx.strokeRect(
				(r.x - view.x) * view.zoom,
				(r.y - view.y) * view.zoom,
				r.w * view.zoom,
				r.h * view.zoom,
			);
		}
		// Push the world layer, let the ported WindowManager push every GUI window
		// (each into its persistent back buffer) plus the HUD buffer, then composite
		// the whole stack in push order — world, windows, HUD — over a cleared screen
		// (SDL20Video.cpp:293–313). The GUI is never scaled: canvas px == authored
		// CHU coords (Window::WillDraw sets each buffer's frame origin).
		gameVideo.pushDrawingBuffer(sceneBuf);
		if (hudCanvas) {
			globalColorCycle.advanceTime(Date.now());
			hudCanvas.manager.drawWindows(gameVideo);
		}
		gameVideo.swapBuffers();
		// Interim portrait decoration (dead tint, damage flash, status icons) stays a
		// host painter above the composited HUD until PortraitWindow::DrawSelf owns it
		// (docs/engine/decisions.md r1019/r1022).
		if (hudCanvas) hudCanvas.paintPortraits(ctx);
	};
	drawWorld();

	emptyEl.style.display = "none";
	setStatus(
		`${campaignLabel} · ${areaName}: ${map.actors.length} actors (${sprites} sprites) · click select/move/attack/talk`,
	);
	mountLab({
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
	// its WindowManager tap dispatches to the CHU windows and the two GameControl taps
	// observe MouseMove/KeyDown (GameControl.cpp:116–118). Only events the manager
	// reports unconsumed reach the world handlers below — the host stand-in for the
	// game window's View chain, which is not a CHU window yet.
	const engineEvent = (type, me, extra = {}) => ({
		type,
		pos: new Point(me.x, me.y),
		button: me.button,
		buttonStates: me.buttonStates,
		mod: me.mod,
		repeats: me.repeats,
		delta: { x: me.deltaX ?? 0, y: me.deltaY ?? 0 },
		...extra,
	});
	const dispatchEngine = (e) => hudCanvas?.events.dispatchEvent(e) ?? false;
	gc.setPointerOverWorld(false);
	canvas.addEventListener(
		"pointerenter",
		(event) => {
			gc.setPointerOverWorld(true);
			if (!hudCanvas) gc.onGlobalMouseMove(mouseEvent(event));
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
	canvas.addEventListener("mousedown", (ev) => {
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
	});
	window.addEventListener("mousemove", (ev) => {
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
	});
	window.addEventListener("mouseup", (ev) => {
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
	});
	canvas.addEventListener(
		"wheel",
		(ev) => {
			ev.preventDefault();
			// SDL's wheel convention: positive y scrolls away from the user (zoom in).
			// Each DOM event is one click, scaled by the speed (SDL20Video.cpp:919–938).
			const delta = { x: 0, y: -Math.sign(ev.deltaY) * eng.getMouseScrollSpeed() };
			// CHU scrollbars and text areas consume the wheel first
			// (Window.js:274 MouseWheel → onMouseWheelScroll chain); unconsumed
			// events keep zooming the world.
			if (dispatchEngine(engineEvent(EventType.MouseScroll, mouseEvent(ev), { delta }))) return;
			if (isWorldInputBlocked()) return;
			gc.onMouseWheelScroll(delta);
		},
		{ passive: false },
	);
	canvas.addEventListener("contextmenu", (ev) => ev.preventDefault());
	const onGameKeyDown = (ev) => {
		if (ev.defaultPrevented) return;
		if (ev.target.closest?.("input, textarea, [contenteditable]")) return;
		const plain = !ev.shiftKey && !ev.ctrlKey && !ev.metaKey && !ev.altKey;
		const functionKey = plain && /^F([1-9]|1[0-2])$/.exec(ev.key);
		if (functionKey && !ev.repeat && bottomPane?.pressActionButton(Number(functionKey[1]) - 1)) {
			ev.preventDefault();
			return;
		}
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
		const inPreview = guiPreview?.overlay.contains(ev.target);
		const guiKey = ev.key.toLowerCase();
		if (guiActiveKey === "load" || guiActiveKey === "save") return;
		const topWindow = { i: "inventory", r: "record", o: "options" }[guiKey];
		if (!hudCanvas && !ev.ctrlKey && !ev.altKey && !ev.metaKey && topWindow) {
			if (!ev.repeat) void openTopWindow(topWindow);
			ev.preventDefault();
			return;
		}
		if (!inPreview && ev.target.closest?.("button, select, summary")) return;
		if (inPreview || isWorldInputBlocked()) return;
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
		// MenuWindow.RestPress etc.), so the interim host shortcuts stand down.
		if (!hudCanvas && guiKey === "z" && plain) {
			eng.restParty(); // refusal reasons and the result go to the game log
			ev.preventDefault();
			return;
		}
		const uiWindow = {
			l: "log",
			c: "character",
			w: "spells",
			p: "spells",
			b: "store",
		};
		if (!hudCanvas && plain && uiWindow[guiKey]) {
			if (uiWindow[guiKey] === "log") window.dispatchEvent(new Event("grb-toggle-log"));
			else if (guiKey === "w" || guiKey === "p") gameUI.openSpells?.(guiKey === "w" ? 1 : 0);
			else gameUI.toggle(uiWindow[guiKey]);
			ev.preventDefault();
			return;
		}
		if (!key) return;
		// EventMgr → WindowManager tap, then the GameControl KeyDown tap (DispatchEvent:
		// TAB shows the names, ESCAPE resets the bar — GameControl.cpp:687–701) observes
		// the key regardless. Only a key no window consumed reaches OnKeyPress, which is
		// the game window's View::OnKeyPress (the host stand-in for that chain).
		const consumed = dispatchEngine(key);
		if (!hudCanvas) gc.dispatchEvent(key);
		if (consumed) {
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
		if (gc.onKeyPress(key, key.mod)) ev.preventDefault();
	};
	const onGameKeyUp = (ev) => {
		if (ev.defaultPrevented || isWorldInputBlocked() || guiPreview?.overlay.contains(ev.target))
			return;
		if (ev.target.closest?.("button, input, select, textarea, summary, [contenteditable]")) return;
		const key = keyEventFromDom(ev);
		if (!key) return;
		if (!dispatchEngine(key) && gc.onKeyRelease(key, key.mod)) ev.preventDefault();
	};
	window.addEventListener("keydown", onGameKeyDown, { signal: keyboard.signal });
	window.addEventListener("keyup", onGameKeyUp, { signal: keyboard.signal });
	// A window blur drops held keys (no keyup arrives): release the scroll keys.
	window.addEventListener(
		"blur",
		() => {
			pressed = 0;
			auxiliaryPress = null;
			gc.clearMouseState();
			releaseScrollKeys();
			gc.displayHeadHPNames(false);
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
	// The toolbar status can wrap without a window resize. Track the actual
	// viewport so the canvas buffer and click-to-world transform stay aligned.
	const viewportObserver = new ResizeObserver(() => {
		sizeCanvas();
		gameVideo.resize(canvas.width, canvas.height);
		gc.setFrameSize(canvas.width, canvas.height);
		// Re-anchor the engine-drawn HUD panes to the new screen size
		// (upstream effect of a video-mode window reload, WindowManager.cpp:66).
		hudCanvas?.resize();
		clampView();
	});
	viewportObserver.observe(stage);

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
						.map((s) => eng.prefetchString(s).catch(() => "")),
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
	function frame(now = performance.now()) {
		requestAnimationFrame(frame);
		if (now - perf.last < FRAME_MS - 1) return; // 1ms slack for rAF jitter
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
		// Freeze the clock while the host prepares resources or waits to start a manual save.
		if (
			pendingLoads.size ||
			swapping ||
			manualSavePending ||
			guiLoading === "save" ||
			guiLoading === "load" ||
			guiActiveKey === "save" ||
			guiActiveKey === "load"
		) {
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
		if (advanced && !pendingLoads.size && eng.game.getCurrentArea() === map) {
			// Fallback AI for script-less creatures only: authored BCS scripts now run
			// (boot-scripts wiring); a hostile creature without any script that was
			// attacked fights back against its LastAttacker when idle.
			for (const a of map.actors) {
				if (a.InParty || a.getStat(IE.IE_STATE_ID) & IE.STATE_DEAD) continue;
				if (a.getStat(IE.IE_EA) < IE.EA_EVILCUTOFF) continue;
				if (a.Scripts.some(Boolean)) continue; // authored AI owns this creature
				if (a.CurrentAction || a.actionQueue.length) continue;
				const attacker = a.objects.LastAttacker
					? map.getActorByGlobalID(a.objects.LastAttacker)
					: null;
				if (attacker && !(attacker.getStat(IE.IE_STATE_ID) & IE.STATE_DEAD)) {
					const action = eng.textCompiler?.generateActionDirect("NIDSpecial3()", attacker);
					if (action) a.commandActor(action);
				}
			}
		}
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
		if (perfGpu) {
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
	const cached = new CachedFilesystem(fs, { namespace });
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
		await saveHandle(dir).catch(() => {}); // best-effort persistence
		await boot(withCache(new WebFilesystem(dir), `folder:${dir.name}`), dir.name);
	} catch (err) {
		if (err?.name !== "AbortError") reportBootFailure(err);
	}
});

const startupParams = new URLSearchParams(location.search);
const gameUrl = startupParams.get("game");
const imported = startupParams.get("imported");
offerImported().catch(() => {});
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
			else setStatus("picked folder needs re-opening (permission) — use Open folder…");
		})
		.catch(() => {});
}

// Dev live-reload: scripts/server.mjs pushes an SSE "change" after each esbuild rebuild.
if (typeof __GRB_DEV__ !== "undefined" && __GRB_DEV__) {
	const es = new EventSource("/esbuild");
	es.addEventListener("change", () => location.reload());
}
