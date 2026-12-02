// SPDX-License-Identifier: GPL-2.0-or-later
// Pre-game GUI phase: the engine's campaign menus and character generation
// scripts run on an engine WindowManager drawn to the
// canvas, fed by the same EventMgr path as the in-game HUD. Upstream, Interface::Main
// keeps running HandleFlags/DrawWindows before any game window exists
// (Interface.cpp:1029–1100); this host loop is that slice. It ends when
// HandleFlags' QF_ENTERGAME reaches the host enterGame seam
// (Interface.cpp:852–884), and resolves with the protagonist it was given.

import {
	CHUImporter,
	EventMgr,
	EventType,
	extToType,
	GEM_MB,
	getWindowManager,
	LOG_LEVEL,
	mainLogger,
	Point,
	setWindowManager,
	WindowManager,
} from "@grb/engine";
import { keyEventFromDom, modifiersFromDom } from "@grb/platform-web/input";

const BUTTON = [GEM_MB.ACTION, GEM_MB.MIDDLE, GEM_MB.MENU]; // DOM button → GEM_MB_*

/**
 * Run the campaign menus until the scripts enter or quit the game.
 * @param {object} eng boot result
 * @param {HTMLCanvasElement} canvas the fixed 1024×768 frame
 * @param {object} video the engine Video over the canvas
 * @param {{ saveConfig?: () => boolean, signal?: AbortSignal }} [options]
 * @returns {Promise<{pc: object|null, saved: boolean}|null>} EnterGame result, or null on quit
 */
export async function runCharGenScreen(
	eng,
	canvas,
	video,
	{ saveConfig, signal: bootSignal } = {},
) {
	if (!(await eng.scheduler.getBytes("GUICG", extToType("chu")))) {
		mainLogger.event(LOG_LEVEL.ERROR, "CharGen", {}, "GUICG.chu is not in this installation");
		throw new Error("GUICG.chu is not in this installation");
	}
	const hasFeature = eng.gameData.services.hasFeature;
	const manager = new WindowManager({
		getMouseScrollSpeed: () => eng.getMouseScrollSpeed(),
		// one clock: reuse the engine's injected GetMilliseconds (I6)
		getMilliseconds: () => eng.getMilliseconds?.() ?? Date.now(),
		hasFeature,
		getImageMgr: (ref) => eng.cache.peekImageMgr?.(ref) ?? null,
		getScreenSize: () => ({ w: canvas.width, h: canvas.height }),
		createTooltip: () => eng.createTooltip?.() ?? null,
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
	manager.setEventMgr(events);
	const priorGlobalManager = getWindowManager();
	setWindowManager(manager); // core->GetWindowManager()
	const getFont = (ref) => eng.getFont?.(ref) ?? eng.cache.peekBamFont?.(ref) ?? null;
	// GUIFactory::LoadWindowPack (GUIFactory.cpp:14–22) reads the pack lazily.
	manager.setGUIFactory(
		new CHUImporter({
			windowManager: manager,
			getString: (r) => eng.getString(r),
			getFont,
			getButtonFont: () => eng.getButtonFont?.() ?? null,
			getBackgroundSprite: eng.cache.peekMosSprite,
			getAnimationFactory: eng.cache.peekBamFactory,
			scrollbarTemplate: eng.cache.peekScrollbarTemplate?.(),
			hasFeature,
			getBytes: (ref, type) => eng.scheduler.getBytesSync?.(ref, type) ?? null,
		}),
	);
	// GemRB.LoadWindow (GUIScript.cpp:503–533 → WindowManager.cpp:87–100).
	const priorServices = eng.guiHooks.windowServices;
	const priorManager = eng.guiHooks.windowManager;
	eng.guiHooks.windowManager = manager;
	eng.guiHooks.windowServices = {
		loadWindow: (id, pack, pos) => manager.loadWindow(id, pack, pos),
		gs: eng.guiScript, // GUIScript-module seams (ListResources, GetPlayerPortrait)
		getAnimationFactory: eng.cache.peekBamFactory,
		getFont,
		saveConfig,
	};

	const toScreen = (ev) => {
		const rect = canvas.getBoundingClientRect();
		return new Point(
			Math.trunc((ev.clientX - rect.left) * (canvas.width / rect.width)),
			Math.trunc((ev.clientY - rect.top) * (canvas.height / rect.height)),
		);
	};
	let last = null;
	const mouse = (type, ev, fields) => {
		const pos = toScreen(ev);
		const e = {
			type,
			pos,
			button: BUTTON[ev.button] ?? 0,
			buttonStates:
				(ev.buttons & 1 ? GEM_MB.ACTION : 0) |
				(ev.buttons & 4 ? GEM_MB.MIDDLE : 0) |
				(ev.buttons & 2 ? GEM_MB.MENU : 0),
			mod: modifiersFromDom(ev),
			repeats: ev.detail || 1,
			delta: { x: last ? last.x - pos.x : 0, y: last ? last.y - pos.y : 0 },
			...fields,
		};
		last = pos;
		events.dispatchEvent(e);
	};
	const listeners = new AbortController();
	const { signal } = listeners;
	canvas.addEventListener("mousedown", (ev) => mouse(EventType.MouseDown, ev), { signal });
	window.addEventListener("mousemove", (ev) => mouse(EventType.MouseMove, ev), { signal });
	window.addEventListener("mouseup", (ev) => mouse(EventType.MouseUp, ev), { signal });
	canvas.addEventListener(
		"wheel",
		(ev) => {
			ev.preventDefault();
			// SDL20Video.cpp:919–938: one wheel step scaled by mouse scroll speed.
			const speed = eng.getMouseScrollSpeed();
			mouse(EventType.MouseScroll, ev, {
				deltaX: Math.sign(ev.deltaX) * speed,
				deltaY: -Math.sign(ev.deltaY) * speed,
			});
		},
		{ signal, passive: false },
	);
	window.addEventListener(
		"keydown",
		(ev) => {
			// Only a host text field keeps its own keys; a focused toolbar button must
			// not swallow typing meant for the engine's TextEdit (SDL delivers every
			// key and SDL_TEXTINPUT to the GemRB window, SDL20Video.cpp).
			if (ev.target.closest?.("input, textarea, select, video, [contenteditable]")) return;
			const key = keyEventFromDom(ev);
			if (!key) return;
			ev.preventDefault();
			events.dispatchEvent(key);
			// SDL_TEXTINPUT arrives separately for printable keys (SDL20Video.cpp).
			if (key.character && !ev.ctrlKey && !ev.metaKey && !ev.altKey)
				events.dispatchEvent(EventMgr.createTextEvent(ev.key));
		},
		{ signal },
	);
	window.addEventListener(
		"keyup",
		(ev) => {
			const key = keyEventFromDom(ev);
			if (key) events.dispatchEvent(key);
		},
		{ signal },
	);

	let resolveEntry;
	let rejectEntry;
	const entered = new Promise((resolve, reject) => {
		resolveEntry = resolve;
		rejectEntry = reject;
	});
	const priorEnterGame = eng.guiHooks.enterGame;
	eng.guiHooks.enterGame = (pc, saved) => resolveEntry({ pc, saved });
	eng.guiScriptSvc().setNextScript("Start"); // bg2/Start.py:115–165
	bootSignal?.addEventListener("abort", () => resolveEntry(null), { signal, once: true });
	if (bootSignal?.aborted) resolveEntry(null);

	let running = true;
	let frameRequest;
	const frame = () => {
		if (!running) return;
		// Interface::Main's frame before the game window exists (timers, flags, GameLoop).
		try {
			if (!eng.updatePregameLoop()) {
				resolveEntry(null);
				return;
			}
			manager.drawWindows(video);
			video.swapBuffers();
			frameRequest = requestAnimationFrame(frame);
		} catch (error) {
			mainLogger.error("CharGen", "Pregame loop failed: {}", error.message);
			rejectEntry(error);
		}
	};
	frameRequest = requestAnimationFrame(frame);
	try {
		return await entered;
	} finally {
		running = false;
		cancelAnimationFrame(frameRequest);
		listeners.abort();
		manager.dispose();
		eng.guiHooks.enterGame = priorEnterGame;
		eng.guiHooks.windowServices = priorServices;
		eng.guiHooks.windowManager = priorManager;
		if (getWindowManager() === manager) setWindowManager(priorGlobalManager);
	}
}
