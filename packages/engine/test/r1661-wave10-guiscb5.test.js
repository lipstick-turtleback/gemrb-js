// SPDX-License-Identifier: GPL-2.0-or-later
// W10-GUISB-9 — the save window's control table was the BG2 arm only (`ROWS = 4`,
// BG2 offsets and strrefs as module constants), so the IWD2 five-row layout and the
// PST layout could never be selected and every non-BG2 game bound the wrong controls.
// Upstream keeps the table as module state chosen in OpenSaveWindow
// (GUISAVE.py:26–29, 41–48) and GetSaveTime dispatches on GameCheck (:88–98).
// ctrl_offset: 0 save, 1 delete, 2 portraits, 3 name label, 4 date label, 5 scrollbar,
// 6 cancel, 7 confirm name field, 8 confirm date, 9 confirm portraits, 10 confirm save,
// 11 confirm cancel, 12 delete dialog window.

import assert from "node:assert/strict";
import test from "node:test";
import {
	Button,
	bindSaveWindow,
	Label,
	Region,
	ScrollBar,
	saveLayout,
	saveTime,
	WindowManager,
} from "../src/index.js";

function add(window, id, control) {
	control.controlId = id;
	window.addSubview(control);
	return control;
}

/** A GUISAVE:0 window for an arbitrary layout: the layout's own ids plus the fixed
 * ones (area previews 1..rows, name/date labels, edit control and the help text). */
function saveWindow(manager, layout) {
	const win = manager.createWindow(0, new Region(0, 0, 640, 480));
	const [saveBtn, delBtn, portraits, , , scroll, cancel] = layout.offset;
	add(win, scroll, new ScrollBar(new Region(40, 0, 10, 84)));
	add(win, cancel, new Button(new Region(0, 0, 20, 20)));
	for (let i = 0; i < layout.rows; i++) {
		add(win, 1 + i, new Button(new Region(0, 0, 20, 20)));
		add(win, saveBtn + i, new Button(new Region(0, 0, 20, 20)));
		add(win, delBtn + i, new Button(new Region(0, 0, 20, 20)));
		add(win, layout.offset[3] + i, new Label(new Region()));
		add(win, layout.offset[4] + i, new Label(new Region()));
		for (let j = 0; j < 6; j++)
			add(win, portraits + i * 6 + j, new Button(new Region(0, 0, 20, 20)));
	}
	return win;
}

const fakeSave = (name, date = "Day 3") => ({
	getName: () => name,
	getGameDate: () => date,
	getPreview: () => null,
	getPortrait: () => null,
});

function bind(win, layout, extra = {}) {
	const calls = { saved: [] };
	bindSaveWindow(win, {
		saves: [fakeSave("Slot A")],
		getString: (ref) => `[${ref}]`,
		loadWindow: () => null,
		preview: null,
		layout,
		onSave: (slot, name) => calls.saved.push([slot, name]),
		onDelete: async () => true,
		...extra,
	});
	return calls;
}

test("W10-GUISB-9: saveLayout picks the IWD2 five-row table and the PST strrefs", () => {
	const iwd2 = saveLayout({ gameType: "iwd2" });
	assert.equal(iwd2.rows, 5, "GUISAVE.py:42–43");
	assert.deepEqual(
		iwd2.offset,
		[55, 60, 25, 0x10000005, 0x1000000a, 23, 22, 3, 0x10000004, 40, 7, 8, 2],
	);
	assert.equal(iwd2.savVersion, 22, "SAV v22 for IWD2");
	assert.equal(iwd2.portraitSize, 21, "portraits are 21×21 (GUISAVE.py:81–82)");
	const pst = saveLayout({ gameType: "pst" });
	assert.equal(pst.rows, 4);
	assert.deepEqual(
		pst.offset,
		[14, 18, 22, 0x10000004, 0x10000008, 13, 46, 1, 0x10000002, 6, 4, 5, 3],
	);
	assert.equal(pst.strs.cancel, 4196, "PST has its own strrefs (GUISAVE.py:45–47)");
	assert.equal(pst.strs.save, 28645);
	const bg2 = saveLayout({ gameType: "bg2ee" });
	assert.equal(bg2.rows, 4);
	assert.equal(bg2.strs.save, 15588, "the BG2/EE table is unchanged");
	assert.equal(bg2.offset[0], 26);
});

test("W10-GUISB-9: an IWD2 save window binds its own ids and resizes the portraits", () => {
	const manager = new WindowManager();
	const layout = saveLayout({ gameType: "iwd2" });
	const win = saveWindow(manager, layout);
	bind(win, layout, { gameType: "iwd2", getGameVar: () => 0 });
	// five rows: the fifth save/delete pair exists only in the IWD2 table
	assert.equal(win.getControl(59).text, "[15588]", "row 5 save button (55+4)");
	assert.equal(win.getControl(64).text, "[13957]", "row 5 delete button (60+4)");
	assert.equal(win.getControl(22).text, "[13727]", "the IWD2 cancel button (22)");
	assert.equal(win.getControl(26).text, "", "the BG2 cancel id is not used");
	const portrait = win.getControl(25);
	assert.deepEqual(
		{ w: portrait.frame.w, h: portrait.frame.h },
		{ w: 21, h: 21 },
		"GUISAVE.py:81–82 SetSize(21,21)",
	);
});

test("W10-GUISB-9: PST binds its own control numbers and strrefs", () => {
	const manager = new WindowManager();
	const layout = saveLayout({ gameType: "pst" });
	const win = saveWindow(manager, layout);
	bind(win, layout, { gameType: "pst", getGameVar: () => 0 });
	assert.equal(win.getControl(14).text, "[28645]", "PST save button (offset 14)");
	assert.equal(win.getControl(18).text, "[28640]", "PST delete button (offset 18)");
	assert.equal(win.getControl(46).text, "[4196]", "PST cancel (offset 46)");
	assert.equal(win.getControl(26).text, "", "the BG2 save button id stays blank");
});

test("W10-GUISB-9: GetSaveTime dispatches on the game family", () => {
	const save = fakeSave("Slot A", "Day 3");
	// BG2/EE: the chapter name from the str_chapter table (GUISAVE.py:26, 90–93)
	assert.equal(
		saveTime({ gameType: "bg2ee" }, save, { getString: (r) => `[${r}]`, getGameVar: () => 1 }),
		"[48007], Day 3",
	);
	assert.equal(
		saveTime({ gameType: "bg2" }, save, { getString: (r) => `[${r}]`, getGameVar: () => 3 }),
		"[16205], Day 3",
		"chapter 3 → the third table entry",
	);
	// BG1: the chapter title strref is 16202 + the CHAPTER0 token (GUISAVE.py:94–97)
	assert.equal(
		saveTime({ gameType: "bg1" }, save, {
			getString: (r) => `[${r}]`,
			getToken: () => "2",
		}),
		"[16204]. Day 3",
	);
	// everything else shows the plain date
	assert.equal(
		saveTime({ gameType: "iwd2" }, save, { getString: (r) => `[${r}]`, getGameVar: () => 1 }),
		"Day 3",
	);
});

test("W10-GUISB-9: a five-row window scrolls by its own row count", () => {
	const manager = new WindowManager();
	const layout = saveLayout({ gameType: "iwd2" });
	const win = saveWindow(manager, layout);
	const saves = Array.from({ length: 8 }, (_, i) => fakeSave(`Slot ${i}`));
	bind(win, layout, { saves, gameType: "iwd2", getGameVar: () => 0 });
	const scrollbar = win.getControl(23);
	// top() = max(0, 8 - 5 + 1) = 4 — one more than the four-row window would give
	assert.equal(scrollbar.getValueRange()[1], 4, "ScrollBarPress uses num_rows (GUISAVE.py:106)");
	assert.equal(scrollbar.value, 4);
});
