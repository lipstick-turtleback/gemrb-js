// SPDX-License-Identifier: GPL-2.0-or-later
import assert from "node:assert/strict";
import test from "node:test";
import { Font } from "@gemrb-js/formats/core/GUI/TextSystem/Font.js";
import { Region } from "@gemrb-js/formats/core/Region.js";
import { Button } from "../src/core/GUI/Button.js";
import { GEM_KEY } from "../src/core/GUI/EventMgr.js";
import { getGuiDictionary, setGuiDictionary } from "../src/core/GUI/GUIScriptInterface.js";
import { Label } from "../src/core/GUI/Label.js";
import { TextArea } from "../src/core/GUI/TextArea.js";
import { Window } from "../src/core/GUI/Window.js";
import { creditsPress, movieState, onLoad, playPress } from "../src/GUIScripts/GUIMOVIE.js";
import { controlSetVarAssoc, textAreaSetOptions } from "../src/plugins/GUIScript/GUIScript.js";

function addControl(win, control, id) {
	control.controlId = id;
	win.addSubview(control);
	return control;
}

function makeMovieWindow() {
	const win = new Window(new Region(0, 0, 640, 480));
	const list = addControl(
		win,
		new TextArea(new Region(20, 40, 400, 300), new Font(null, 10, 8)),
		0,
	);
	const play = addControl(win, new Button(new Region(0, 400, 60, 20)), 2);
	const credits = addControl(win, new Button(new Region(70, 400, 60, 20)), 3);
	const done = addControl(win, new Button(new Region(140, 400, 60, 20)), 4);
	const closed = [];
	win.manager = {
		closeWindow: (w) => closed.push(w),
		orderBack: () => {},
	};
	return { win, list, play, credits, done, closed };
}

function makeTable(rows) {
	return {
		rows,
		getRowCount: () => rows.length,
		getRowName: (i) => rows[i][0],
		queryField: (r, c) => rows[r]?.[1]?.[c] ?? "*",
	};
}

function makeSvc(win, flags = {}) {
	const calls = { loads: [], movies: [], scripts: [] };
	const svc = {
		calls,
		isBG2OrEE: true,
		loadWindow: (id, pack) => {
			calls.loads.push([id, pack]);
			return win;
		},
		loadTable: () =>
			makeTable([
				["BGSUNSET", ["100"]],
				["BGBG", ["101"]],
				["BGSC", ["102"]],
			]),
		getVar: (name) => getGuiDictionary().get(name) ?? 0,
		getString: (ref) => `str${ref}`,
		playMovie: (resref, flags2) => calls.movies.push([resref, flags2]),
		setNextScript: (name) => calls.scripts.push(name),
		...flags,
	};
	return svc;
}

test("OnLoad lists only the enabled MOVIDESC movies and binds MovieIndex", () => {
	setGuiDictionary(new Map());
	const { win, list, play, credits, done } = makeMovieWindow();
	const svc = makeSvc(win);
	getGuiDictionary().set("BGSUNSET", 1);
	getGuiDictionary().set("BGSC", 1);

	onLoad(svc);

	assert.deepEqual(svc.calls.loads, [[0, "GUIMOVIE"]]);
	assert.equal(list.selectOptions.numOpts(), 2);
	assert.deepEqual(
		list.selectOptions.spans.map((span) => span.text()),
		["str100", "str102"],
	);
	assert.equal(getGuiDictionary().get("MovieIndex"), 0, "SetOptions var association");
	assert.equal(play.text, "str17318");
	assert.equal(credits.text, "str15591");
	assert.equal(done.text, "str11973");
	assert.deepEqual(done.hotKey, { key: GEM_KEY.ESCAPE, mod: 0, global: false });
	assert.equal(movieState().movieWindow, win);
});

test("PlayPress counts MovieIndex down through the enabled rows only", () => {
	setGuiDictionary(new Map());
	const { win } = makeMovieWindow();
	const svc = makeSvc(win);
	getGuiDictionary().set("BGSUNSET", 1);
	getGuiDictionary().set("BGSC", 1);
	onLoad(svc);

	getGuiDictionary().set("MovieIndex", 0);
	playPress(svc);
	assert.deepEqual(svc.calls.movies, [["BGSUNSET", 1]]);

	getGuiDictionary().set("MovieIndex", 1);
	playPress(svc);
	assert.deepEqual(svc.calls.movies, [
		["BGSUNSET", 1],
		["BGSC", 1],
	]);

	getGuiDictionary().set("MovieIndex", 99);
	playPress(svc);
	assert.equal(svc.calls.movies.length, 2, "out-of-range index plays nothing");
});

test("CreditsPress on BG1/BG2 closes the window and opens GUISONGS", () => {
	setGuiDictionary(new Map());
	const { win, closed } = makeMovieWindow();
	const svc = makeSvc(win, { isBG1: true });
	onLoad(svc);

	creditsPress(svc);
	assert.deepEqual(closed, [win]);
	assert.deepEqual(svc.calls.scripts, ["GUISONGS"]);
	assert.deepEqual(svc.calls.movies, []);
});

test("CreditsPress on other games plays the CREDITS movie", () => {
	setGuiDictionary(new Map());
	const { win } = makeMovieWindow();
	const svc = makeSvc(win, { isBG1: false, isBG2OrEE: false });
	onLoad(svc);

	creditsPress(svc);
	assert.deepEqual(svc.calls.movies, [["CREDITS", 1]]);
});

test("OnLoad refuses a missing window or table", () => {
	const svc = makeSvc(null);
	svc.loadWindow = () => null;
	assert.equal(onLoad(svc), null);
	assert.equal(movieState().movieWindow, null);

	const { win } = makeMovieWindow();
	const noTable = makeSvc(win);
	noTable.loadTable = () => null;
	assert.equal(onLoad(noTable), null);
	assert.equal(movieState().moviesTable, null);
});

test("textAreaSetOptions resolves strrefs, keeps strings and rejects bad input", () => {
	const win = new Window(new Region(0, 0, 640, 480));
	const area = addControl(win, new TextArea(new Region(0, 0, 300, 200), new Font(null, 10, 8)), 0);
	const gs = { getString: (ref) => `str${ref}` };

	assert.equal(textAreaSetOptions(gs, area, [100, "plain"]), null);
	assert.deepEqual(
		area.selectOptions.spans.map((span) => span.text()),
		["str100", "plain"],
	);
	assert.equal(textAreaSetOptions(gs, area, null), null); // logged refusal
	assert.equal(textAreaSetOptions(gs, area, [{}]), null); // logged refusal
	assert.equal(textAreaSetOptions(gs, null, []), null); // logged refusal
});

test("controlSetVarAssoc binds with SET and applies the optional range", () => {
	setGuiDictionary(new Map());
	const win = new Window(new Region(0, 0, 640, 480));
	const button = addControl(win, new Button(new Region(0, 0, 40, 20)), 7);

	controlSetVarAssoc(null, button, "Option", 3);
	assert.equal(button.dictVariable(), "Option");
	assert.equal(button.getValue(), 3);
	assert.equal(getGuiDictionary().get("Option"), 3);

	controlSetVarAssoc(null, button, "Bounded", 9, 0, 5);
	assert.equal(button.getValue(), 5, "value clamps into the range");
	assert.equal(getGuiDictionary().get("Bounded"), 5);

	assert.equal(controlSetVarAssoc(null, null, "X", 0), null); // logged refusal
});
