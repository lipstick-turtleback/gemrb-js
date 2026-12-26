// SPDX-License-Identifier: GPL-2.0-or-later
// What the host package and the page must leave to the engine (AGENTS.md rules 13 and 14). Each of these stand-ins was there
// once; the reason it went is with it.
import assert from "node:assert/strict";
import { globSync, readFileSync } from "node:fs";
import test from "node:test";

const ROOT = new URL("../../", import.meta.url).pathname;
const sources = globSync(
	["packages/host/src/**/*.js", "apps/game/**/*.{js,jsx}", "packages/scenarios/src/**/*.js"],
	{ cwd: ROOT },
)
	.filter((file) => !/\/(dist|testing|harness)\/|\.test\.js$/.test(file))
	.map((file) => ({
		file,
		code: readFileSync(ROOT + file, "utf8")
			.replaceAll(/\/\*[\s\S]*?\*\//g, "")
			.replaceAll(/^\s*\/\/.*$/gm, ""),
	}));
const harness = readFileSync(`${ROOT}apps/game/harness/chu.js`, "utf8");

function nobody(pattern, why, among = sources) {
	const found = among.filter(({ code }) => pattern.test(code)).map(({ file }) => file);
	assert.deepEqual(found, [], why);
}
const times = (pattern) =>
	sources.reduce((sum, { code }) => sum + code.split(pattern).length - 1, 0);

test("the sources are found", () => {
	for (const file of [
		"packages/host/src/game.js",
		"apps/game/main.js",
		"apps/game/boot/open-game.js",
	])
		assert.ok(
			sources.some((source) => source.file === file),
			file,
		);
});

test("creatures decide by their scripts alone (W10-GUISC-4)", () => {
	const played = sources.filter(({ file }) => !file.startsWith("packages/scenarios"));
	nobody(/NIDSpecial3/, "no attack is commanded from outside", played);
	nobody(/LastAttacker/, "nobody looks for one who was hit", played);
});

test("SDL's driver makes the engine's input (HIN-1, HIN-2)", () => {
	const byHand =
		/createKeyEvent|createTextEvent|createMouseEvent|type: EventType\.|gc\.on(Mouse|Key)|\b(events|win|manager)\.dispatchEvent\(/;
	nobody(byHand, "no events by hand");
	assert.doesNotMatch(harness, byHand);
	nobody(/keyEventFromDom|modifiersFromDom|platform-web\/input/, "no second way in");
	nobody(/canvas-video|pixi-video|createCanvasVideo|createPixiVideo|get\("video"\)/, "one driver");
	assert.equal(times("createSDLInput("), 1, "one adapter");
	assert.equal(
		times("eng.registerInterfaceHotKeys?.(events)"),
		1,
		"Ctrl+Space: Interface.cpp:665–671",
	);
	assert.equal(times("video.setEventMgr("), 1, "one EventMgr, for the menus and the game");
	assert.match(harness, /createSDLInput\(video\.SDL, canvas\)/);
});

test("hot keys are the engine's: keymap.ini and GEM_FUNCTIONX (W15-11, W15-13)", () => {
	nobody(
		/guiKey === "l"|pressActionButton|\^F\(\[1-9\]\|1\[0-2\]\)\$/,
		"no short cuts of the host",
	);
});

test("scrolling, the color cycle and the dim under a modal window are the engine's", () => {
	nobody(/edgeScrollOffset\s*=/i, "EDGE-SCROLL-1");
	nobody(/globalColorCycle\.advanceTime\(/, "W15-14: Interface.cpp:1052, 1058");
	nobody(/a:\s*136\b/, "UE-PI-2: WindowManager.cpp:694–705 darkens the world");
});

test("dates come from the engine (W13-CLK)", () => {
	nobody(/setGamedaysAndHourToken/, "tokens of a date");
});

test("leaving a game is the engine's own pair of calls (EXIT-4)", () => {
	nobody(/\breturnToStart\s*:|\bonQuitGame\s*:/, "a member of that name would hide them");
});

test("the engine says which windows the game has (WP28-1)", () => {
	assert.equal(times("eng.getWindowPack()"), 1);
	nobody(/hasWideScreenMod/, "nobody works it out again");
});

test("one place boots an engine, and one closes it (SAVELOAD24-F3, HOST28-1)", () => {
	const page = sources.filter(({ file }) => file.startsWith("apps/game/"));
	const count = (text) => page.reduce((sum, { code }) => sum + code.split(text).length - 1, 0);
	assert.equal(count("await bootEngine("), 1);
	assert.equal(count("session.used = true"), 1);
	assert.equal(count("session.used = false"), 0, "never taken back");
	nobody(
		/hudTopPage\(\) === "load"/,
		"the timer of the load window runs in the loop (LOADFREEZE-1)",
	);
	const leaves = page.flatMap(
		({ code }) => code.match(/location(\.assign|\.replace|\[how\])\(/g) ?? [],
	);
	assert.deepEqual(leaves.sort(), ["location.replace(", "location[how]("], "startOver and goTo");
});
