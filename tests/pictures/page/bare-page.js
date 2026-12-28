// SPDX-License-Identifier: GPL-2.0-or-later
// The game alone on a page: engine, SDL, files and host, and nothing that makes a picture finer. One pixel of the game is
// one pixel of the canvas. It opens what the address names, with the same words as the web page:
//
//   ?frame=1366x768                       the size of the picture
//   ?game=/bg1                            BG1:EE, /iwdee for IWD:EE, otherwise BG2:EE
//   (nothing more)                        the start menu
//   ?scenario=<id>                        builds a prepared moment, saves it, and goes on to that save
//   ?save=<slot>[&saveWorldMap=WORLDM25]  a saved game
//
// `src/stage.js` finds the game through the `__grb…` handles set here. The web page has the same.

import {
	ArchiveFilesystem,
	Button,
	bootEngine,
	CoreSettings,
	Font,
	Label,
	LOG_LEVEL,
	mainLogger,
	Point,
	SClassID,
	seedInstance,
} from "@gemrb-js/engine";
import {
	createCharacterExportServices,
	createGameClock,
	createSDLVideo,
	enterGame,
	FIRST_CONFIG,
	gameConfig,
	gameFrame,
	mountEngine,
	runMenus,
	worldMapOf,
} from "@gemrb-js/host";
import { createWebFilms } from "@gemrb-js/platform-web/area-film";
import { webCompression as compression } from "@gemrb-js/platform-web/compression";
import { HttpFilesystem } from "@gemrb-js/platform-web/http-filesystem";
import { createWebMovieFactory } from "@gemrb-js/platform-web/movies";
import { SaveFilesystem } from "@gemrb-js/platform-web/save-filesystem";
import { createTimeService } from "@gemrb-js/platform-web/time";
import {
	buildDebugSave,
	devEntryRecipe,
	findRecipe,
	markSavedCampaign,
	recipeWorldMap,
} from "@gemrb-js/scenarios";
import { createSDL } from "@gemrb-js/sdl";
import { createSDLAudio } from "@gemrb-js/sdl/web";
import { SETTINGS } from "./settings.js";

const params = new URLSearchParams(location.search);
const canvas = document.getElementById("view");
const { signal } = new AbortController(); // the page lives as long as its game
const log = (level) => (text) => mainLogger.event(level, "SDL", {}, "{}", text);

async function boot(frame, clock) {
	const SDL = createSDL({ log: log(LOG_LEVEL.ERROR) });
	const audio = createSDLAudio({ SDL, log: (_level, text) => log(LOG_LEVEL.WARNING)(text) });
	const video = await createSDLVideo(canvas, {
		SDL,
		width: frame.w,
		height: frame.h,
		config: new CoreSettings(),
	});
	const files = new ArchiveFilesystem(new HttpFilesystem(params.get("game") ?? "/game"));
	const saves = new SaveFilesystem(files);
	await saves.prepareSync();
	const film = (ref) => eng.scheduler.getBytesSync(ref, SClassID.IE_WBM_CLASS_ID);
	const eng = await bootEngine({
		filesystem: saves,
		compression,
		config: gameConfig({
			frame,
			settings: params.has("firstRun") ? FIRST_CONFIG : SETTINGS,
			worldMap: worldMapOf(params.get("save") && params.get("saveWorldMap")),
		}),
		video,
		makeMoviePlayer: createWebMovieFactory(canvas, files, signal, () => 0, {
			languagePath: () => eng.config.GameLanguagePath,
			readArchived: film,
		}),
		openAreaFilm: createWebFilms(film, document, signal),
		audio: audio.SDL,
		time: createTimeService(),
		getMilliseconds: clock.now,
		...createCharacterExportServices(saves),
	});
	return { eng, video, saves };
}

/** Builds a prepared moment, and goes on with its save as with any other. */
async function build(id, eng, saves) {
	const slot = await buildDebugSave(eng, saves, id);
	const url = new URL(location.href);
	url.searchParams.delete("scenario");
	url.searchParams.set("save", slot.getPath());
	if (recipeWorldMap(findRecipe(id)) === "WORLDM25")
		url.searchParams.set("saveWorldMap", "WORLDM25");
	location.replace(url);
}

async function open() {
	const frame = gameFrame(params.get("frame"));
	const clock = createGameClock();
	const { eng, video, saves } = await boot(frame, clock);
	window.__grbBoot = eng;
	const mounted = mountEngine(eng, video, { canvas, frame, compression, signal });
	canvas.focus();
	if (params.has("scenario")) return build(params.get("scenario"), eng, saves);

	const saveSlot = params.get("save");
	if (saveSlot)
		eng.armDevStart(
			devEntryRecipe(eng, {
				saveSlot,
				onSaveQueued: () =>
					markSavedCampaign(eng.guiScriptSvc(), worldMapOf(params.get("saveWorldMap"))),
			}),
		);
	window.__grbMenu = mounted.windows.manager;
	const saveConfig = () => true; // the settings of a scene end with it
	const entry = await runMenus(mounted, { saveConfig, signal });
	if (!entry) return;
	const { pc: leader, saved } = entry;
	const area = saved ? leader?.AreaName || eng.game.currentArea : leader.AreaName;
	const game = await enterGame(mounted, { clock, start: { area, leader, saved } });
	window.__grbHud = await game.openWindows({
		saves,
		saveOperation: (write) => write(),
		onLoadGame: () => mainLogger.error("Host", "This page opens one game and loads no other"),
		saveConfig,
	});
	game.draw();
	window.__grbDraw = game.draw;
	window.__grbBusy = game.waits;
	window.__grbControl = eng.control; // the last one: it says that the game is ready
	game.run();
}

// GemRB's debug modes are on too, or some faults of the scripts would stay unsaid.
mainLogger.setConfig({ level: "message", categories: { loop: "warning" } });
window.__grbParts = { Button, Font, Label, Point };
window.__grbTakeDice?.(seedInstance);
await open();
