// The game in a web page: puts the parts of the page together, then opens a game or waits on the welcome screen.
// SPDX-License-Identifier: GPL-2.0-or-later

import {
	Button,
	Font,
	getWindowManager,
	Label,
	LOG_LEVEL,
	mainLogger,
	Point,
	seedInstance,
} from "@gemrb-js/engine";
import { blockCache } from "@gemrb-js/platform-web/block-cache";
import { createSDL } from "@gemrb-js/sdl";
import { createSDLAudio } from "@gemrb-js/sdl/web";
import { createGameChooser } from "./boot/choose-game.js";
import { openGame } from "./boot/open-game.js";
import { mountPopover, mountRangeReadouts } from "./chrome/controls.js";
import { reportBootFailure } from "./chrome/page-chrome.js";
import { mountPreviews } from "./chrome/previews.js";
import { offerInstall, prepareOffline } from "./chrome/pwa.js";
import { createScreen } from "./chrome/screen.js";
import { mountDebugDrawer } from "./debug/debug-drawer.js";
import {
	createLogControl,
	mountDebugGeometry,
	mountLogPanel,
	redrawDebugGeometry,
} from "./debug/log-console.js";
import { mountLogView } from "./debug/log-view.js";
import { offerPictures, preparePictures, showPictures } from "./pictures/pictures.js";

const byId = (id) => document.getElementById(id);
const params = new URLSearchParams(location.search);

// The release check (tests/pictures/src/stage.js) takes the dice before anything rolls them, and measures windows.
window.__grbParts = { Button, Font, Label, Point };
window.__grbTakeDice?.(seedInstance);
window.__grbBlockCache = blockCache; // the blocks read from the game's files: stats.reads, stats.fetches

/**
 * The log of the engine and the page (packages/engine-docs/mechanics/runtime/logging.md). `__grbLog` on the console and Debug tools ›
 * Log choose what is shown; `?grbLog=<level>` does it for one visit.
 */
function bindLog() {
	const storage = () => {
		try {
			return window.localStorage;
		} catch (error) {
			mainLogger.debug("Host", "The log filter will not be kept: {}", error?.message ?? error);
			return null;
		}
	};
	const control = createLogControl(mainLogger, {
		storage: storage(),
		urlLevel: params.get("grbLog"),
		urlGeometry: params.get("debugGeometry"),
		onGeometryChange: () => redrawDebugGeometry(getWindowManager()),
	});
	window.__grbLog = control;
	mountLogPanel(byId("log-filter-rows"), control, mainLogger);
	mountLogView(mainLogger);
	mountDebugGeometry(byId("debug-geometry"), control);
}

/** The page's one SDL (rule 23): the engine's drivers for sound and picture use the same, as GemRB links one libSDL2. */
function openSDL() {
	const sdl = createSDL({
		log: (text) => mainLogger.event(LOG_LEVEL.ERROR, "SDL", {}, "{}", text),
	});
	const audio = createSDLAudio({
		SDL: sdl,
		thread: new URL("./sound-thread.js", import.meta.url),
		log: (level, text) =>
			mainLogger.event(
				level === "error" ? LOG_LEVEL.ERROR : LOG_LEVEL.WARNING,
				"Audio",
				{},
				"{}",
				text,
			),
	});
	window.__grbAudio = audio; // __grbAudio.SDL.Mix_Playing(-1) counts the busy channels
	// a browser lets no page make sound before the first click or key
	for (const type of ["pointerdown", "keydown"])
		window.addEventListener(type, () => audio.resume(), { once: true });
	return { sdl, audio };
}

bindLog();
mountDebugDrawer();
mountPopover("settings-toggle", "settings-menu");
mountPopover("game-toggle", "game-menu");
mountRangeReadouts();
mountPreviews();
const { sdl, audio } = openSDL();
const screen = createScreen(byId("view"), { sdl, params });
const chooser = createGameChooser(
	(files, label, source, id) =>
		openGame(files, label, source, id, {
			screen,
			audio,
			pathWorker: new URL("./path-worker.js", import.meta.url),
			preparePictures,
			opened: chooser.opened,
		}),
	showPictures,
);
void offerPictures();
chooser.start().catch(reportBootFailure);

if (import.meta.GRB_SITE) {
	offerInstall(window, byId("install-app"));
	void prepareOffline(navigator, byId("offline-status"), byId("update-app"), () =>
		location.reload(),
	);
}
// apps/game/build/server.mjs says "change" after each build
if (typeof __GRB_DEV__ !== "undefined" && __GRB_DEV__)
	new EventSource("/esbuild").addEventListener("change", () => location.reload());
