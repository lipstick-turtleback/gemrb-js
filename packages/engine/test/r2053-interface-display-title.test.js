// r2053 — IF-1: the window title reaches the display.
//
// Upstream builds the title in LoadGemRBINI: when config.GameName is still GEMRB_STRING,
// `[resources] WindowTitle` decides it (Interface.cpp:1545–1553). Interface::Setup then
// hands GameName to VideoDriver->CreateDisplay (Interface.cpp:458–466), where the SDL
// driver passes it to SDL_CreateWindow (SDL20Video.cpp:140) — the OS window title.
//
// The port had no caller of the display seam in production (hosts created their own
// canvas), so WindowTitle reached no consumer. r2053 makes boot the caller.
// SPDX-License-Identifier: GPL-2.0-or-later
import assert from "node:assert/strict";
import test from "node:test";
import { MemoryFilesystem } from "@gemrb-js/formats/core/Resources/memory-fs.js";
import { parseIni } from "@gemrb-js/formats/plugins/INIImporter/INIImporter.js";
import { bootEngine } from "../src/boot.js";
import { loadGemRBFeatures } from "../src/core/Interface.js";
import { CoreSettings, GEMRB_STRING } from "../src/core/InterfaceConfig.js";

const quiet = {
	warning() {},
	debug() {},
	message() {},
	error() {},
	once() {},
	getLevel: () => 0,
};

/** A boot filesystem that reaches the video setup (boot needs fonts.2da for that). */
function bootFs() {
	return new MemoryFilesystem().addFile(
		"override/fonts.2da",
		"2DA V1.0\n0\nRESREF FONT_NAME PX_SIZE STYLE BACKGRND FLAGS\n",
	);
}

test("LoadGemRBINI fills GameName from [resources] WindowTitle (Interface.cpp:1545–1553)", () => {
	// The vendored bg2ee table carries `WindowTitle = Baldur's Gate 2 EE`.
	const config = new CoreSettings();
	assert.equal(config.GameName, GEMRB_STRING); // InterfaceConfig.h:65 default
	const ini = parseIni("[resources]\nWindowTitle = Baldur's Gate 2 EE\n");
	loadGemRBFeatures(ini, config);
	assert.equal(config.GameName, `${GEMRB_STRING} running Baldur's Gate 2 EE`);
});

test("LoadGemRBINI's WindowTitle read keeps upstream's GEMRB_STRING default and empty case", () => {
	// GetKeyAsString("resources", "WindowTitle", GEMRB_STRING) — a missing key answers the
	// default, so GameName becomes "GemRB.js running GemRB.js" (upstream's own literal).
	const missing = new CoreSettings();
	loadGemRBFeatures(parseIni("[resources]\n"), missing);
	assert.equal(missing.GameName, `${GEMRB_STRING} running ${GEMRB_STRING}`);
	// An empty value is StringView().empty() upstream → the "unknown game" suffix. The INI
	// parser drops a valueless assignment, so this branch takes an ini that answers "".
	const empty = new CoreSettings();
	loadGemRBFeatures({ getKeyAsBool: () => false, getKeyAsString: () => "" }, empty);
	assert.equal(empty.GameName, `${GEMRB_STRING} running unknown game`);
});

test("LoadGemRBINI never overwrites a GameName the host chose", () => {
	const config = new CoreSettings();
	config.GameName = "My Own Title";
	loadGemRBFeatures(parseIni("[resources]\nWindowTitle = Baldur's Gate 2 EE\n"), config);
	assert.equal(config.GameName, "My Own Title");
	// config is optional (existing call sites pass the ini alone).
	assert.doesNotThrow(() => loadGemRBFeatures(parseIni("[resources]\n")));
});

test("bootEngine calls the driver's CreateDisplay with LoadGemRBINI's title (:457–465)", async () => {
	const calls = [];
	const video = {
		init: () => 0,
		screenSize: { w: 1024, h: 768 },
		createDisplay(size, bpp, fullscreen, title, vsync) {
			calls.push({ size, bpp, fullscreen, title, vsync });
			return 0;
		},
	};
	const eng = await bootEngine({ filesystem: bootFs(), video, logger: quiet });
	assert.equal(calls.length, 1);
	const [call] = calls;
	// The keyless filesystem detects bg2, so the classic vendored gemrb.ini answers.
	assert.equal(call.title, `${GEMRB_STRING} running Baldur's Gate 2`);
	assert.equal(call.bpp, 32); // CoreSettings default (InterfaceConfig.h)
	assert.equal(call.size.w, 1024); // the display the host actually created
	assert.equal(call.size.h, 768);
	assert.equal(call.vsync, true); // config.CapFPS == 0
	assert.equal(call.fullscreen, 0); // vars.Get("Full Screen", 0) (:451)
	assert.ok(eng.game);
});

test("bootEngine's title follows the game type's own gemrb.ini (rule 15)", async () => {
	const calls = [];
	const video = {
		init: () => 0,
		screenSize: { w: 800, h: 600 },
		createDisplay(size, bpp, fullscreen, title, vsync) {
			calls.push({ size, bpp, fullscreen, title, vsync });
			return 0;
		},
	};
	await bootEngine({
		filesystem: bootFs(),
		config: { gameType: "bg2ee" },
		video,
		logger: quiet,
	});
	assert.equal(calls[0]?.title, `${GEMRB_STRING} running Baldur's Gate 2 EE`);
});

test("a driver that cannot create its display stops the boot (Interface.cpp:465–467)", async () => {
	const video = {
		init: () => 0,
		screenSize: { w: 640, h: 480 },
		createDisplay: () => -1, // GEM_ERROR
	};
	await assert.rejects(
		bootEngine({ filesystem: bootFs(), video, logger: quiet }),
		/Cannot initialize shaders\./,
	);
});
