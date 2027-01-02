// The page around the game: what each phase says, and that the script and the markup agree.
// SPDX-License-Identifier: GPL-2.0-or-later
import assert from "node:assert/strict";
import { globSync, readFileSync } from "node:fs";
import test from "node:test";
import { DEFAULT_FILTER, loadFilter } from "@gemrb-js/screen-filters";
import { mountDebugDrawer } from "../debug/debug-drawer.js";
import { fakePage, pageIds as ids } from "../testing/fake-page.js";
import { bindSwitch, mountPopover } from "./controls.js";
import { pageFilters } from "./filters/index.js";
import {
	explainFailure,
	explainSaveRefusal,
	gameName,
	openRefusal,
	PHASES,
	placeStatus,
	reportBootFailure,
	setPhase,
	setStatus,
	showRefusal,
	statusTone,
} from "./page-chrome.js";

const read = (file) => readFileSync(new URL(`../${file}`, import.meta.url), "utf8");
const html = read("index.html");
const page = new URL("../", import.meta.url);
const css = globSync("styles/*.css", { cwd: page }).map(read).join("\n");

test("ids are unique, and every id the host scripts look up is on the page", () => {
	assert.equal(new Set(ids).size, ids.length, "no id is used twice");
	const files = globSync(["*.js", "{boot,chrome,debug,library,pictures,saves,warmup}/*.{js,jsx}"], {
		cwd: page,
	}).filter((file) => !file.endsWith(".test.js"));
	assert.ok(files.length > 25, "the scripts of the page were found");
	for (const file of files) {
		const asked = [
			...read(file).matchAll(
				/(?:getElementById|byId|mountPopover|bindSwitch)\("([\w-]+)"(?:, "([\w-]+)")?/g,
			),
			...read(file).matchAll(/(?:querySelector|\$)\("#([\w-]+)"\)/g),
		].flatMap((m) => [m[1], m[2]].filter(Boolean));
		assert.deepEqual(
			asked.filter((id) => !ids.includes(id)),
			[],
			file,
		);
	}
});

test("every icon the page uses is drawn, and every drawn one is used", () => {
	const dialogs = globSync("{library,pictures,saves}/*.jsx", { cwd: page }).map(read).join("\n");
	const used = new Set([
		...[...html.matchAll(/href="#(i-[\w-]+)"/g)].map((m) => m[1]),
		...[...dialogs.matchAll(/<Icon name="([\w-]+)"/g)].map((m) => `i-${m[1]}`),
	]);
	const drawn = new Set([...html.matchAll(/<symbol id="(i-[\w-]+)"/g)].map((m) => m[1]));
	assert.deepEqual([...used].sort(), [...drawn].sort());
});

test("a phase shows its own screen, and a game on screen hides them all", (t) => {
	const el = fakePage(t, { phase: "welcome" }).byId;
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
	const el = fakePage(t, { phase: "playing" }).byId;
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
	const el = fakePage(t, { phase: "loading" }).byId;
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
	const el = fakePage(t, { phase: "playing" }).byId;
	setStatus("New campaign");
	reportBootFailure(openRefusal("NO_GAME_KEY", "no chitin.key in Saves"), "Saves");
	assert.equal(document.body.dataset.phase, "playing");
	assert.equal(el("status").dataset.tone, "error");
	t.mock.timers.tick(12_000);
	assert.equal(el("status").textContent, "New campaign");
});

test("a second refusal does not take the first one for the line to go back to", (t) => {
	t.mock.timers.enable({ apis: ["setTimeout"] });
	const el = fakePage(t, { phase: "playing" }).byId;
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
		new URL("../../../packages/engine/src/core/SaveGameIterator.js", import.meta.url),
		"utf8",
	);
	const reasons = engine.match(/CAN_SAVE_REASONS = Object\.freeze\(\{([^}]+)\}/)[1];
	const codes = [...reasons.matchAll(/^\s*(\d+):/gm)].map((m) => Number(m[1]));
	assert.ok(codes.length >= 10);
	for (const code of codes) assert.notEqual(explainSaveRefusal(code, "?"), "?", `reason ${code}`);
	assert.equal(explainSaveRefusal(-1, "The save failed"), "The save failed");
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

/** The page with its menus closed, and what the player does there. */
function chromePage(t, phase) {
	const { byId } = fakePage(t, { phase });
	for (const id of ids) byId(id).hidden = true;
	const send = (target, type, fields = {}) =>
		target.dispatchEvent(Object.assign(new Event(type), fields));
	return { get: byId, send, focused: () => document.activeElement?.id ?? null };
}

for (const [phase, keys] of [
	["playing", "view"],
	["welcome", "settings-toggle"],
])
	test(`closing the settings hands the keys to #${keys} (${phase})`, (t) => {
		const { focused, get, send } = chromePage(t, phase);
		mountPopover("settings-toggle", "settings-menu");
		const [toggle, menu] = [get("settings-toggle"), get("settings-menu")];
		send(toggle, "click");
		assert.deepEqual([menu.hidden, focused()], [false, null], "open: the keys stay with it");
		send(toggle, "click");
		assert.deepEqual([menu.hidden, focused()], [true, keys]);
		document.activeElement = null;
		send(toggle, "click");
		send(toggle.parentElement, "keydown", { key: "Escape" });
		assert.deepEqual([menu.hidden, focused()], [true, keys]);
	});

test("the debug drawer never keeps the game's keys after a mouse click", (t) => {
	const { focused, get, send } = chromePage(t, "playing");
	mountDebugDrawer();
	send(Object.assign(get("debug-tools"), { checked: true }), "change");
	for (const id of ["debug-toggle", "debug-close"]) {
		document.activeElement = null;
		send(get(id), "click");
		assert.equal(focused(), "view", id);
	}
	const box = { type: "checkbox", focus: () => assert.fail("the switch keeps the keys") };
	const tick = (detail) => {
		document.activeElement = null;
		const click = Object.assign(new Event("click"), { detail });
		Object.defineProperty(click, "target", { value: box });
		get("debug-drawer").dispatchEvent(click);
		return focused();
	};
	assert.equal(tick(1), "view", "ticked with the mouse");
	assert.equal(tick(0), null, "ticked with the keyboard: Tab goes on from there");
});

test("the debug drawer goes into the full screen with the picture, and comes back", (t) => {
	const { get } = chromePage(t, "playing");
	mountDebugDrawer();
	const [drawer, stage] = [get("debug-drawer"), get("stage")];
	const turn = (fullscreenElement) => {
		Object.assign(document, { fullscreenElement });
		document.dispatchEvent(new Event("fullscreenchange"));
	};
	turn(stage);
	assert.equal(drawer.parent, stage, "nothing outside of it would be seen");
	turn(null);
	assert.equal(drawer.parent, document.body);
});

test("the status line names the place, and gives a tester the area's code too", (t) => {
	const at = { place: "Temple District", area: "AR0900", label: "Saved campaign" };
	assert.equal(placeStatus(at), "Temple District");
	assert.equal(placeStatus({ ...at, place: "" }), "Saved campaign", "an interior has no name");
	assert.equal(
		placeStatus({ ...at, label: "Test party", debug: true }),
		"Test party · Temple District · AR0900",
	);
	const page = fakePage(t, { phase: "playing" }).byId;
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
	assert.deepEqual(on, ["sharp-text", "fine-art", "outlines", "film-grain"]);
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
});

test("the menu of filters goes from the cheapest to the dearest, all three tube screens among them", () => {
	const costs = pageFilters.map(({ cost }) => cost);
	assert.deepEqual(
		costs,
		[...costs].sort((a, b) => a - b),
	);
	// their lines are the rows of the game's own picture
	for (const name of ["crt-aperture", "crt-lottes", "crt-cathode"])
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
