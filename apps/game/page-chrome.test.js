// The page around the game: what each phase says, and that the script and the markup agree.
// SPDX-License-Identifier: GPL-2.0-or-later
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { DEFAULT_FILTER, loadFilter } from "@gemrb-js/screen-filters";
import { pageFilters } from "./filters/index.js";
import {
	bindSwitch,
	explainFailure,
	explainSaveRefusal,
	gameName,
	mountDebugDrawer,
	mountPopover,
	openRefusal,
	PHASES,
	placeStatus,
	reportBootFailure,
	setPhase,
	setStatus,
	showRefusal,
	statusTone,
} from "./page-chrome.js";

const read = (file) => readFileSync(new URL(`./${file}`, import.meta.url), "utf8");
const html = read("index.html");
const css = read("style.css");
const ids = [...html.matchAll(/\bid="([^"]+)"/g)].map((m) => m[1]);

/** Just enough of a page: every id of index.html is an element that remembers what it is given. */
function fakePage(t, phase) {
	const elements = new Map(
		ids.map((id) => [id, { id, dataset: {}, textContent: "", hidden: false }]),
	);
	const before = [globalThis.document, globalThis.window];
	globalThis.document = {
		body: { dataset: { phase } },
		getElementById: (id) => elements.get(id) ?? null,
	};
	globalThis.window = { showDirectoryPicker() {} };
	t.after(() => {
		[globalThis.document, globalThis.window] = before;
	});
	return (id) => elements.get(id);
}

test("ids are unique, and every id the host scripts look up is on the page", () => {
	assert.equal(new Set(ids).size, ids.length, "no id is used twice");
	for (const file of ["main.js", "page-chrome.js", "lab.js"]) {
		const asked = [
			...read(file).matchAll(/(?:getElementById|byId|mountPopover)\("([\w-]+)"(?:, "([\w-]+)")?/g),
			...read(file).matchAll(/(?:querySelector|\$)\("#([\w-]+)"\)/g),
		].flatMap((m) => [m[1], m[2]].filter(Boolean));
		assert.ok(asked.length > 5, `${file}: the lookups were found`);
		assert.deepEqual(
			asked.filter((id) => !ids.includes(id)),
			[],
			file,
		);
	}
});

test("every icon the page uses is drawn, and every drawn one is used", () => {
	const used = new Set([...html.matchAll(/href="#(i-[\w-]+)"/g)].map((m) => m[1]));
	const drawn = new Set([...html.matchAll(/<symbol id="(i-[\w-]+)"/g)].map((m) => m[1]));
	assert.deepEqual([...used].sort(), [...drawn].sort());
});

test("a phase shows its own screen, and a game on screen hides them all", (t) => {
	const el = fakePage(t, "welcome");
	for (const phase of PHASES) {
		setPhase(phase);
		assert.equal(document.body.dataset.phase, phase);
		assert.equal(el("empty").hidden, phase === "menu" || phase === "playing", phase);
	}
	for (const phase of ["welcome", "loading", "error"])
		assert.ok(css.includes(`[data-phase="${phase}"] #empty > .`), `${phase} has a screen`);
	assert.throws(() => setPhase("paused"), /unknown page phase/);
});

test("the status dot tells done, busy and failed apart", () => {
	assert.equal(statusTone("Main menu"), "info");
	assert.equal(statusTone("Loading AR0602…"), "busy");
	assert.equal(statusTone("Copying: 1 of 2 GB", 0.5), "busy");
	assert.equal(statusTone("Copy failed: disk full"), "error");
});

test("counted work shows its bar, and the next message takes it away", (t) => {
	const el = fakePage(t, "playing");
	setStatus("Copying", { progress: 0.25 });
	assert.equal(el("task-progress").hidden, false);
	assert.equal(el("task-progress").value, 0.25);
	setStatus("Done");
	assert.equal(el("task-progress").hidden, true);
});

test("an address is not a name; a folder is", () => {
	assert.equal(gameName("/game"), "your game");
	assert.equal(gameName("http://127.0.0.1/bg2"), "your game");
	assert.equal(gameName(""), "your game");
	assert.equal(gameName("Baldur's Gate II"), "Baldur's Gate II");
});

test("a wrong folder names the folder and the missing file, and offers no useless retry", (t) => {
	const el = fakePage(t, "loading");
	reportBootFailure(openRefusal("NO_GAME_KEY", "no chitin.key in Saves"), "Saves");
	assert.equal(document.body.dataset.phase, "error");
	assert.match(el("failure-text").textContent, /chitin\.key in “Saves”/);
	assert.equal(el("retry").hidden, true);
	reportBootFailure(new Error("engine stopped"), "Saves");
	assert.equal(el("failure-detail").textContent, "engine stopped", "the cause is kept");
	assert.equal(el("retry").hidden, false);
});

test("a refused folder leaves the running game on screen, and the line comes back", (t) => {
	t.mock.timers.enable({ apis: ["setTimeout"] });
	const el = fakePage(t, "playing");
	setStatus("New campaign");
	reportBootFailure(openRefusal("NO_GAME_KEY", "no chitin.key in Saves"), "Saves");
	assert.equal(document.body.dataset.phase, "playing");
	assert.equal(el("status").dataset.tone, "error");
	t.mock.timers.tick(12_000);
	assert.equal(el("status").textContent, "New campaign");
});

test("a second refusal does not take the first one for the line to go back to", (t) => {
	t.mock.timers.enable({ apis: ["setTimeout"] });
	const el = fakePage(t, "playing");
	setStatus("New campaign");
	showRefusal(explainSaveRefusal(2));
	assert.match(el("status").textContent, /conversation/);
	t.mock.timers.tick(5_000);
	showRefusal(explainSaveRefusal(3));
	t.mock.timers.tick(8_000);
	assert.match(el("status").textContent, /fight/, "the new one has its own full time");
	t.mock.timers.tick(5_000);
	assert.equal(el("status").textContent, "New campaign");
	showRefusal(explainSaveRefusal(3));
	setStatus("Loading AR0602…");
	t.mock.timers.tick(12_000);
	assert.equal(el("status").textContent, "Loading AR0602…", "news is not overwritten");
});

test("every reason the engine has against saving is explained", () => {
	const engine = readFileSync(
		new URL("../../packages/engine/src/core/SaveGameIterator.js", import.meta.url),
		"utf8",
	);
	const reasons = engine.match(/CAN_SAVE_REASONS = Object\.freeze\(\{([^}]+)\}/)[1];
	const codes = [...reasons.matchAll(/^\s*(\d+):/gm)].map((m) => Number(m[1]));
	assert.ok(codes.length >= 10);
	for (const code of codes) assert.notEqual(explainSaveRefusal(code, "?"), "?", `reason ${code}`);
	assert.equal(explainSaveRefusal(-1, "The save failed"), "The save failed");
});

test("the Save button asks the game before it opens the window", () => {
	const open = read("main.js").match(/const openSaveScreen = [\s\S]*?\n\t\};/)[0];
	assert.ok(open.indexOf("eng.canSave()") > 0);
	assert.ok(open.indexOf("eng.canSave()") < open.indexOf("hudCanvas.openSaveWindow()"));
});

test("a moved folder and a missing permission have their own words", () => {
	const moved = Object.assign(new Error("gone"), { name: "NotFoundError" });
	const titles = [
		explainFailure(moved, "BG2"),
		explainFailure(openRefusal("NO_PERMISSION", "denied"), "BG2"),
		explainFailure(new Error("other"), "BG2"),
	].map(({ title }) => title);
	assert.equal(new Set(titles).size, 3);
});

/** A page element that takes listeners and remembers who has the focus. */
function chromePage(t, phase) {
	const focus = { on: null };
	const element = (id) =>
		Object.assign(new EventTarget(), {
			id,
			hidden: true,
			dataset: {},
			attributes: {},
			parentElement: new EventTarget(),
			setAttribute() {},
			contains: () => false,
			querySelectorAll: () => [],
			focus: () => {
				focus.on = id;
			},
		});
	const elements = new Map(ids.map((id) => [id, element(id)]));
	const before = ["document", "window", "localStorage"].map((name) => [
		name,
		Object.getOwnPropertyDescriptor(globalThis, name),
	]);
	const set = (name, value) =>
		Object.defineProperty(globalThis, name, { value, configurable: true, writable: true });
	set(
		"document",
		Object.assign(new EventTarget(), {
			body: { dataset: { phase } },
			getElementById: (id) => elements.get(id) ?? null,
		}),
	);
	set("window", new EventTarget());
	set("localStorage", { getItem: () => null, setItem() {} });
	t.after(() => {
		for (const [name, own] of before)
			if (own) Object.defineProperty(globalThis, name, own);
			else delete globalThis[name];
	});
	const send = (target, type, fields = {}) =>
		target.dispatchEvent(Object.assign(new Event(type), fields));
	return { focus, get: (id) => elements.get(id), send };
}

for (const [phase, keys] of [
	["playing", "view"],
	["welcome", "settings-toggle"],
])
	test(`closing the settings hands the keys to #${keys} (${phase})`, (t) => {
		const { focus, get, send } = chromePage(t, phase);
		mountPopover("settings-toggle", "settings-menu");
		const [toggle, menu] = [get("settings-toggle"), get("settings-menu")];
		send(toggle, "click");
		assert.deepEqual([menu.hidden, focus.on], [false, null], "open: the keys stay with it");
		send(toggle, "click");
		assert.deepEqual([menu.hidden, focus.on], [true, keys]);
		focus.on = null;
		send(toggle, "click");
		send(toggle.parentElement, "keydown", { key: "Escape" });
		assert.deepEqual([menu.hidden, focus.on], [true, keys]);
	});

test("the debug drawer never keeps the game's keys after a mouse click", (t) => {
	const { focus, get, send } = chromePage(t, "playing");
	mountDebugDrawer();
	send(Object.assign(get("debug-tools"), { checked: true }), "change");
	for (const id of ["debug-toggle", "debug-close"]) {
		focus.on = null;
		send(get(id), "click");
		assert.equal(focus.on, "view", id);
	}
	const box = { type: "checkbox", focus: () => assert.fail("the switch keeps the keys") };
	const tick = (detail) => {
		focus.on = null;
		const click = Object.assign(new Event("click"), { detail });
		Object.defineProperty(click, "target", { value: box });
		get("debug-drawer").dispatchEvent(click);
		return focus.on;
	};
	assert.equal(tick(1), "view", "ticked with the mouse");
	assert.equal(tick(0), null, "ticked with the keyboard: Tab goes on from there");
});

test("the status line names the place, and gives a tester the area's code too", (t) => {
	const at = { place: "Temple District", area: "AR0900", label: "Saved campaign" };
	assert.equal(placeStatus(at), "Temple District");
	assert.equal(placeStatus({ ...at, place: "" }), "Saved campaign", "an interior has no name");
	assert.equal(
		placeStatus({ ...at, label: "Test party", debug: true }),
		"Test party · Temple District · AR0900",
	);
	const page = fakePage(t, "playing");
	setStatus("Temple District", { title: "Saved campaign · AR0900" });
	assert.equal(page("status").title, "Saved campaign · AR0900");
	setStatus("Saved");
	assert.equal(page("status").title, "Saved");
});

test("the debug tools are hidden until Settings turns them on, and that choice is kept", (t) => {
	const { get, send } = chromePage(t, "playing");
	assert.match(html, /<button id="debug-toggle"[^>]* hidden /, "no button before the script runs");
	// a drawer left open by the page before this switch existed must not come back by itself
	const kept = new Map([["grb.ui.debugDrawer", '{"open":true,"tab":"lab"}']]);
	localStorage.getItem = (key) => kept.get(key) ?? null;
	localStorage.setItem = (key, value) => kept.set(key, value);
	const [tools, toggle, drawer] = ["debug-tools", "debug-toggle", "debug-drawer"].map(get);
	const shown = () => [tools.checked, !toggle.hidden, !drawer.hidden];
	const backtick = () => {
		const key = Object.assign(new Event("keydown", { cancelable: true }), { code: "Backquote" });
		window.dispatchEvent(key);
		return key.defaultPrevented;
	};
	const turn = (on) => send(Object.assign(tools, { checked: on }), "change");
	mountDebugDrawer();
	assert.deepEqual(shown(), [false, false, false]);
	assert.equal(backtick(), false, "the key is the game's");
	assert.deepEqual(shown(), [false, false, false]);
	turn(true);
	assert.deepEqual(shown(), [true, true, false], "the button first, the drawer on request");
	assert.equal(backtick(), true);
	assert.deepEqual(shown(), [true, true, true]);
	assert.deepEqual(JSON.parse(kept.get("grb.ui.debugDrawer")), {
		tools: true,
		open: true,
		tab: "lab",
	});
	turn(false);
	assert.deepEqual(shown(), [false, false, false], "off takes the open drawer along");
});

test("a switch starts as the page has it, keeps what is chosen, and works without storage", (t) => {
	const { get, send } = chromePage(t, "playing");
	const kept = new Map();
	localStorage.getItem = (key) => kept.get(key) ?? null;
	localStorage.setItem = (key, value) => kept.set(key, value);
	const bind = (id, checked, forced) => {
		const [el, seen] = [Object.assign(get(id), { checked }), []];
		bindSwitch(id, `grb.${id}`, (on) => seen.push(on), forced);
		return { el, seen, turn: (on) => send(Object.assign(el, { checked: on }), "change") };
	};
	const fresh = bind("frame-rate", true);
	assert.deepEqual(fresh.seen, [true], "nothing kept yet");
	assert.equal(kept.size, 0, "looking is not choosing");
	fresh.turn(false);
	assert.deepEqual(fresh.seen, [true, false]);
	assert.equal(kept.get("grb.frame-rate"), "0");

	kept.set("grb.sharp-text", "1");
	assert.deepEqual(bind("sharp-text", false).seen, [true], "the kept choice");
	kept.set("grb.outlines", "1");
	assert.deepEqual(bind("outlines", true, "0").seen, [false], "the address wins");
	assert.equal(kept.get("grb.outlines"), "1", "for this visit only");

	const refuse = () => {
		throw new Error("storage is off");
	};
	Object.assign(localStorage, { getItem: refuse, setItem: refuse });
	const alone = bind("creature-circles", false);
	alone.turn(true);
	assert.deepEqual(alone.seen, [false, true]);
});

test("how creatures look is a setting, in a section closed at first, not a debug tool", () => {
	const menu = html.slice(html.indexOf('id="settings-menu"'), html.indexOf('id="fullscreen"'));
	const [, tweaks] = menu.match(/<details>([\s\S]*?)<\/details>/);
	assert.match(tweaks, /<summary>GUI tweaks<\/summary>/);
	assert.deepEqual(
		[...tweaks.matchAll(/\bid="([^"]+)"/g)].map((m) => m[1]),
		["outlines", "creature-circles", "film-grain"],
	);
});

test("a first visit starts with the owner's settings", async () => {
	const menu = html.slice(html.indexOf('id="settings-menu"'), html.indexOf('id="fullscreen"'));
	const on = [...menu.matchAll(/<input type="checkbox" id="([^"]+)" checked>/g)].map((m) => m[1]);
	assert.deepEqual(on, ["outlines", "film-grain", "sharp-text", "fine-art"]);
	assert.deepEqual(
		[...menu.matchAll(/type="range"[^>]* value="(\d+)"/g)].map((m) => m[1]),
		["50", "50"],
	);
	const filter = pageFilters.find(({ name }) => name === DEFAULT_FILTER);
	assert.equal(filter.label, "Snapdragon GSR");
	const { passes } = await loadFilter(DEFAULT_FILTER);
	assert.deepEqual(
		passes.map(({ name }) => name),
		["gsr"],
	);
	assert.match(read("main.js"), /if \(!kept\) return DEFAULT_FILTER;/);
});

test("the menu of filters goes from the cheapest to the dearest, both tube screens among them", () => {
	const costs = pageFilters.map(({ cost }) => cost);
	assert.deepEqual(
		costs,
		[...costs].sort((a, b) => a - b),
	);
	// their lines are the rows of the game's own picture
	for (const name of ["crt-aperture", "crt-lottes"])
		assert.equal(pageFilters.find((filter) => filter.name === name).gamePixels, "only");
});

test("the page starts with the owner's choice of switches", () => {
	const html = read("index.html");
	const ids = [
		"sharp-text",
		"fine-art",
		"highlight",
		"highlight-creatures",
		"outlines",
		"creature-circles",
		"debug-geometry",
		"frame-rate",
		"render-stats",
		"large-picture-cache",
	];
	const inputs = ids.map((id) => html.match(new RegExp(`<input[^>]* id="${id}"[^>]*>`))?.[0]);
	assert.ok(inputs.every(Boolean), "every switch is on the page");
	assert.deepEqual(
		ids.filter((_, i) => / checked\b/.test(inputs[i])),
		["sharp-text", "fine-art", "outlines", "large-picture-cache"], // and the film grain
	);
});
