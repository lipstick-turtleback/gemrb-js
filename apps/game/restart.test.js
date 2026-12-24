// SPDX-License-Identifier: GPL-2.0-or-later
// ONEENGINE-1: whatever ends a game replaces the page, so no page ever holds a second engine.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { noteRestart, RESTART_KEY, restartAddress, takeRestart } from "./restart.js";

const memory = () => {
	const kept = new Map();
	return {
		getItem: (key) => kept.get(key) ?? null,
		setItem: (key, value) => kept.set(key, String(value)),
		removeItem: (key) => kept.delete(key),
	};
};
const main = readFileSync(new URL("./main.js", import.meta.url), "utf8");

test("the new page has the same game and settings, and no way back into the old moment", () => {
	const old =
		"http://h/?game=/a&shader=off&save=save/1&saveWorldMap=WORLDM25&area=AR0700&debug=1&hero=random&chargen=0";
	assert.equal(restartAddress(old, { game: "/a" }), "http://h/?shader=off&game=%2Fa");
	assert.equal(restartAddress(old, { imported: "copy" }), "http://h/?shader=off&imported=copy");
	assert.equal(
		restartAddress(old, {}),
		"http://h/?shader=off",
		"a folder is remembered by the page",
	);
	const again = new URL(restartAddress(old, { game: "/a" }, true));
	assert.equal(again.searchParams.get("save"), "save/1", "Try again tries the same");
});

test("the note is read once: a later reload opens the game as always", () => {
	const store = memory();
	noteRestart({ to: "welcome", films: 7 }, () => store);
	assert.deepEqual(
		takeRestart(() => store),
		{ to: "welcome", films: 7 },
	);
	assert.deepEqual(
		takeRestart(() => store),
		{ to: "game", films: 0 },
	);
});

test("without storage, or with a broken note, the page still starts", () => {
	const none = () => {
		throw new Error("blocked");
	};
	assert.doesNotThrow(() => noteRestart({ to: "welcome" }, none));
	assert.deepEqual(takeRestart(none), { to: "game", films: 0 });
	const store = memory();
	store.setItem(RESTART_KEY, "{");
	assert.deepEqual(
		takeRestart(() => store),
		{ to: "game", films: 0 },
	);
	assert.equal(store.getItem(RESTART_KEY), null, "a broken note is not kept");
});

test("a page starts one engine, and every end of a game goes to a new page", () => {
	assert.match(main, /async function boot\([^)]*\) \{\n\tif \(engineUsed\) return startOver\(/);
	assert.equal(main.match(/await bootEngine\(/g).length, 1, "one place makes an engine");
	assert.equal(main.match(/engineUsed = /g).length, 2, "never taken back"); // declared false, set true
	assert.match(main, /if \(!entry\) return startOver\("welcome"/, "Quit in the main menu");
	assert.match(main, /startOver\(ended\.exit \? "welcome" : "game"/, "Quit in a running game");
	assert.match(
		main,
		/CHANGESCRIPT\)\) clearNextScript\(\);\n\t\tended =/,
		"a load in the game ends it as well, and must not be sent to the menu by an old script name",
	);
	assert.match(
		main,
		/guiHooks\.loadGame = loadFromSlot/,
		"a load in the game gets a new page as well",
	);
	assert.doesNotMatch(
		main,
		/hudTopPage\(\) === "load"/,
		"its timer runs in this loop (LOADFREEZE-1)",
	);
	const over = main.slice(
		main.indexOf("async function startOver"),
		main.indexOf("async function boot("),
	);
	const order = ["whenIdle()", "activeTeardown?.()", "noteRestart(", "location.replace("].map(
		(part) => over.indexOf(part),
	);
	assert.ok(order[0] > 0);
	assert.deepEqual(
		[...order].sort((a, b) => a - b),
		order,
		"saves first, the page last",
	);
	const page = readFileSync(new URL("./index.html", import.meta.url), "utf8");
	assert.ok(page.includes(`getItem("${RESTART_KEY}")`), "the first paint knows the note as well");
});
