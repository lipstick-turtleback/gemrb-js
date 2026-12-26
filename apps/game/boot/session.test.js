// SPDX-License-Identifier: GPL-2.0-or-later
// ONEENGINE-1: whatever ends a game replaces the page, so no page ever holds a second engine.
import assert from "node:assert/strict";
import test from "node:test";
import { fakePage } from "../testing/fake-page.js";
import { RESTART_KEY } from "./restart.js";

let copy = 0;
/** The module as a new page has it. */
const load = () => import(`./session.js?page=${++copy}`);

test("the end of a game: the save is written, the engine closed, a note left, the page replaced", async (t) => {
	const { went, byId } = fakePage(t, { phase: "playing", address: "http://host/?game=/a&save=x" });
	window.__grbBoot = { dictionary: new Map([["SeenIntroVideos", 6]]) };
	const { session, startOver } = await load();
	const order = [];
	session.saves = { whenIdle: async () => order.push("saved") };
	session.close = () => order.push(sessionStorage.getItem(RESTART_KEY) ? "too late" : "closed");
	await Promise.all([
		startOver("welcome", { game: "/a" }, { quit: true }),
		startOver("game", { game: "/b" }), // a second end while the first is under way
	]);
	assert.deepEqual(order, ["saved", "closed"]);
	assert.deepEqual(went, [["replace", "http://host/?game=%2Fa"]]);
	assert.deepEqual(JSON.parse(sessionStorage.getItem(RESTART_KEY)), { to: "welcome", films: 7 });
	assert.equal(document.body.dataset.phase, "welcome");
	assert.equal(byId("empty").hidden, false);
});

test("a game that cannot be closed is left all the same", async (t) => {
	const { went } = fakePage(t, { address: "http://host/?game=/a&area=AR0700" });
	const { session, startOver } = await load();
	session.close = () => {
		throw new Error("broken");
	};
	await startOver("game", { game: "/a" }, { label: "/a", again: true });
	assert.deepEqual(went, [["replace", "http://host/?area=AR0700&game=%2Fa"]]);
	assert.equal(document.body.dataset.phase, "loading");
});

test("another moment is opened by the page that it leads to", async (t) => {
	const { went } = fakePage(t);
	const { goTo } = await load();
	goTo(new URL("http://host/?area=AR0300"));
	assert.deepEqual(went, [["assign", "http://host/?area=AR0300"]]);

	const [, address] = went[0];
	const note = sessionStorage.getItem(RESTART_KEY);
	fakePage(t, { address, left: { [RESTART_KEY]: note } });
	const { session } = await load();
	assert.equal(session.opens, true);
	assert.equal(session.used, false);
	assert.equal(sessionStorage.getItem(RESTART_KEY), null, "the note is read once");
});
