// r2092 — records-window rows REC-1/REC-2 (audit-round6-reload-stubs-2026-12-15.md):
// LastPC tracks the *actor* (GUIREC.py:210–212), and GetReputation clamps before both the
// reptxt row lookup and the printed number (GUIREC.py:659–665).
// SPDX-License-Identifier: GPL-2.0-or-later
import assert from "node:assert/strict";
import test from "node:test";
import { Font } from "@gemrb-js/formats/core/GUI/TextSystem/Font.js";
import { Region } from "@gemrb-js/formats/core/Region.js";
import { Label } from "../src/core/GUI/Label.js";
import { TextArea } from "../src/core/GUI/TextArea.js";
import { WindowManager } from "../src/core/GUI/WindowManager.js";
import { Table } from "../src/core/Table.js";
import { loadCommonTables, resetCommonTables } from "../src/GUIScripts/CommonTables.js";
import { getStatOverview, updateRecordsWindow } from "../src/GUIScripts/GUIREC.js";

// reptxt is indexed by the reputation value itself: 21 rows, column 0 a strref
// (GUIREC.py:663 `table.GetValue (repvalue, 0, GTV_REF)`), so row 20 is "Heroic".
const reptxt = new Table(
	`2DA V1.0\n0\nNAME\n${Array.from({ length: 21 }, (_, i) => `${i} ${29990 + i}`).join("\n")}\n`,
);

/** A description-only window: control 45 is the biography TextArea the sheet writes. */
function makeWindow() {
	const manager = new WindowManager();
	const win = manager.createWindow(3, new Region(0, 0, 640, 480));
	const written = [];
	const area = new TextArea(new Region(25, 25, 180, 90), new Font(null, 10, 8));
	area.controlId = 45;
	const write = area.setText.bind(area);
	area.setText = (text) => {
		written.push(text);
		return write(text);
	};
	win.addSubview(area);
	const name = new Label(new Region(10, 10, 200, 10));
	name.controlId = 0x1000000e;
	win.addSubview(name);
	return { win, written };
}

function makePC(name, inParty, biography) {
	return {
		name,
		InParty: inParty,
		getName: () => name,
		getShortName: () => name,
		getLongName: () => name,
		getStat: () => 0,
		getBase: () => 0,
		getVerbalConstant: () => biography,
		getScriptName: () => "",
		PCStats: null,
	};
}

test("records window follows the actor, not the party slot (GUIREC.py:210–212)", () => {
	resetCommonTables();
	loadCommonTables({ loadTable: () => null, hasResource: () => false });
	const { win, written } = makeWindow();
	const svc = {
		getString: (ref) => `s${ref}`,
		gameData: { loadTable: () => null },
		game: { reputation: 0 },
	};
	const first = makePC("FIRST", 1, 900);
	const second = makePC("SECOND", 1, 901); // same party slot, different actor
	let selected = first;
	svc.GameGetSelectedPCSingle = () => selected;
	updateRecordsWindow(win, svc);
	const afterFirst = written.length;
	assert.ok(afterFirst >= 1, "the first actor writes the description");
	selected = second;
	updateRecordsWindow(win, svc);
	assert.ok(
		written.length > afterFirst,
		"a different actor in the same slot rewrites the description (LastPC holds the actor)",
	);
	assert.equal(win.getControl(0x1000000e).text, "SECOND", "and the sheet follows the actor");
	// the same actor again must not rewrite it (GUIREC.py:210)
	const afterSecond = written.length;
	updateRecordsWindow(win, svc);
	assert.equal(written.length, afterSecond, "the same actor does not rewrite the description");
});

test("reputation is clamped before the row and the number (GUIREC.py:659–665)", () => {
	resetCommonTables();
	loadCommonTables({ loadTable: () => null, hasResource: () => false });
	const pc = makePC("HERO", 1, 0);
	const svc = {
		game: { reputation: 215 }, // ieDword reputation ×10 → 21, above the table's 20
		gameType: "bg2",
		getString: (ref) => (ref === 30010 ? "Heroic" : `s${ref}`),
		gameData: { loadTable: (name) => (name === "reptxt" ? reptxt : null) },
	};
	const text = getStatOverview(pc, undefined, svc);
	assert.match(
		text,
		/Heroic \(20\)/,
		"the reputation row and the number both use the clamped value, never (21)",
	);
	assert.doesNotMatch(text, /\(21\)/);
});

test("a missing reptxt table still prints the clamped number", () => {
	resetCommonTables();
	loadCommonTables({ loadTable: () => null, hasResource: () => false });
	const pc = makePC("HERO", 1, 0);
	const svc = {
		game: { reputation: 300 },
		gameType: "bg2",
		getString: (ref) => `s${ref}`,
		gameData: { loadTable: () => null },
	};
	assert.match(getStatOverview(pc, undefined, svc), /\(20\)/);
});
