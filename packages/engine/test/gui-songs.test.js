// SPDX-License-Identifier: GPL-2.0-or-later
import assert from "node:assert/strict";
import test from "node:test";
import { Font } from "@gemrb-js/formats/core/GUI/TextSystem/Font.js";
import { Region } from "@gemrb-js/formats/core/Region.js";
import { Button } from "../src/core/GUI/Button.js";
import { getGuiDictionary, setGuiDictionary } from "../src/core/GUI/GUIScriptInterface.js";
import { TextArea } from "../src/core/GUI/TextArea.js";
import { Window } from "../src/core/GUI/Window.js";
import {
	creditsPress,
	donePress,
	onLoad,
	playPress,
	songsState,
} from "../src/GUIScripts/GUISONGS.js";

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

const SONGLIST = [
	["0", ["200", "song1"]],
	["1", ["201", "song2"]],
];
const MUSIC = [
	["0", ["song0", "300"]],
	["1", ["song1", "301"]],
	["2", ["song2", "302"]],
];

function makeSvc(win, flags = {}) {
	const calls = { loads: [], music: [], movies: [], scripts: [] };
	const tables = { SONGLIST: makeTable(SONGLIST), MUSIC: makeTable(MUSIC) };
	const svc = {
		calls,
		isBG2OrEE: true,
		loadWindow: (id, pack) => {
			calls.loads.push([id, pack]);
			return win;
		},
		loadTable: (name) => tables[name] ?? null,
		getVar: (name) => getGuiDictionary().get(name) ?? 0,
		getString: (ref) => `str${ref}`,
		loadMusicPL: (resref, flags2) => calls.music.push([resref, flags2]),
		playMovie: (resref, flags2) => calls.movies.push([resref, flags2]),
		setNextScript: (name) => calls.scripts.push(name),
		...flags,
	};
	return svc;
}

test("OnLoad (BG2) lists SONGLIST from column 0 and binds MovieIndex", () => {
	setGuiDictionary(new Map());
	const { win, list, play, credits, done } = makeMovieWindow();
	const svc = makeSvc(win);

	onLoad(svc);

	assert.deepEqual(svc.calls.loads, [[0, "GUIMOVIE"]]);
	assert.equal(songsState().moviesTableName, "SONGLIST");
	assert.deepEqual(
		list.selectOptions.spans.map((span) => span.text()),
		["str200", "str201"],
	);
	assert.equal(getGuiDictionary().get("MovieIndex"), 0);
	assert.equal(play.text, "str17318");
	assert.equal(credits.text, "str15591");
	assert.equal(done.text, "str11973");
});

test("PlayPress (BG2) plays SONGLIST column 1 for the indexed row", () => {
	setGuiDictionary(new Map());
	const { win } = makeMovieWindow();
	const svc = makeSvc(win);
	onLoad(svc);

	getGuiDictionary().set("MovieIndex", 1);
	playPress(svc);
	assert.deepEqual(svc.calls.music, [["song2", 1]]);
});

test("OnLoad (BG1) lists MUSIC from column 1 and PlayPress reads column 0", () => {
	setGuiDictionary(new Map());
	const { win, list } = makeMovieWindow();
	const svc = makeSvc(win, { isBG2OrEE: false, isBG1: true });
	onLoad(svc);

	assert.equal(songsState().moviesTableName, "MUSIC");
	assert.equal(songsState().colOffset, 1);
	assert.deepEqual(
		list.selectOptions.spans.map((span) => span.text()),
		["song1", "song2"],
		"rows from ColOffset on, column 0 (the script lists resrefs on BG1)",
	);

	getGuiDictionary().set("MovieIndex", 0);
	playPress(svc);
	assert.deepEqual(svc.calls.music, [["song1", 1]]);
});

test("CreditsPress plays the credits movie of the game family", () => {
	setGuiDictionary(new Map());
	const { win } = makeMovieWindow();
	const bg2 = makeSvc(win);
	onLoad(bg2);
	creditsPress(bg2);
	assert.deepEqual(bg2.calls.movies, [["endcrdit", 1]]);

	setGuiDictionary(new Map());
	const bg1 = makeSvc(win, { isBG2OrEE: false, isBG1: true });
	onLoad(bg1);
	creditsPress(bg1);
	assert.deepEqual(bg1.calls.movies, [["credits", 1]]);
});

test("DonePress closes and continues with Start2 (ToB) or Start", () => {
	setGuiDictionary(new Map());
	const { win, closed } = makeMovieWindow();
	const svc = makeSvc(win, { hasTOB: true });
	onLoad(svc);

	donePress(svc);
	assert.deepEqual(closed, [win]);
	assert.deepEqual(svc.calls.scripts, ["Start2"]);

	setGuiDictionary(new Map());
	const { win: win2, closed: closed2 } = makeMovieWindow();
	const soa = makeSvc(win2, { hasTOB: false });
	onLoad(soa);
	donePress(soa);
	assert.deepEqual(closed2, [win2]);
	assert.deepEqual(soa.calls.scripts, ["Start"]);
});

test("OnLoad refuses a missing window or table", () => {
	const svc = makeSvc(null);
	svc.loadWindow = () => null;
	assert.equal(onLoad(svc), null);
	assert.equal(songsState().movieWindow, null);

	const { win } = makeMovieWindow();
	const noTable = makeSvc(win);
	noTable.loadTable = () => null;
	assert.equal(onLoad(noTable), null);
	assert.equal(songsState().moviesTable, null);
});
