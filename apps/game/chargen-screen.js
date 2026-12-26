// SPDX-License-Identifier: GPL-2.0-or-later
// Pre-game GUI phase: the engine's start menu, campaign menus and character generation
// scripts run on an engine WindowManager drawn to the canvas, fed by the same EventMgr path
// as the in-game HUD. Upstream, Interface::Main keeps running HandleFlags/DrawWindows
// before any game window exists (Interface.cpp:1029–1100); this host loop is that slice.
// The script it runs is the one bootEngine armed at Init (`SetNextScript("Start")`,
// Interface.cpp:408) — the engine decides the entry, not the host. It ends when HandleFlags'
// QF_ENTERGAME reaches the host enterGame seam (Interface.cpp:852–884), and resolves with
// the protagonist it was given.

import { mainLogger } from "@gemrb-js/engine";

/**
 * Run the campaign menus until the scripts enter, fail, or quit the game.
 * @param {object} eng boot result
 * @param {HTMLCanvasElement} _canvas the fixed game frame (input reaches the engine through SDL)
 * @param {object} video the engine Video over the canvas
 * @param {{manager: object, events: EventMgr}} prepared the shared CHU stack
 * @param {{ saveConfig?: () => boolean, signal?: AbortSignal }} [options]
 * @returns {Promise<{pc: object|null, saved: boolean}|null>} EnterGame result, or null on quit
 */
export async function runCharGenScreen(
	eng,
	_canvas,
	video,
	prepared,
	{ saveConfig, signal: bootSignal } = {},
) {
	const { manager } = prepared;
	eng.guiHooks.windowServices.saveConfig = saveConfig;

	// Input arrives the upstream way: boot gave the SDL driver this same EventMgr
	// (Interface.cpp:1086–1092), and `video.swapBuffers()` below runs PollEvents/ProcessEvent
	// on what sdl-input.js fed @gemrb-js/sdl (audit-host-input-drivers HIN-1). No host listeners.
	const listeners = new AbortController();
	const { signal } = listeners;

	let resolveEntry;
	let rejectEntry;
	const entered = new Promise((resolve, reject) => {
		resolveEntry = resolve;
		rejectEntry = reject;
	});
	const priorEnterGame = eng.guiHooks.enterGame;
	const priorEntryFailed = eng.guiHooks.entryFailed;
	eng.guiHooks.enterGame = (pc, saved) => resolveEntry({ pc, saved });
	eng.guiHooks.entryFailed = rejectEntry;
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
		eng.guiHooks.enterGame = priorEnterGame;
		eng.guiHooks.entryFailed = priorEntryFailed;
	}
}
