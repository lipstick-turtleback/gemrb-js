// r1912 — DualClassWindow (DualClass.py:46–125), the chain's entry window. The round's headline
// is the Back button: upstream puts only `SetText (15416)` inside `if GameCheck.IsBG2OrEE ()`,
// while `OnPress` and `SetState (ENABLED)` sit outside it — so every game gets a working Back
// button, and only the label is BG2/EE-specific. The port had skipped the whole button for the
// other games.
// SPDX-License-Identifier: GPL-2.0-or-later

import assert from "node:assert/strict";
import test from "node:test";
import { IE } from "@gemrb-js/formats/includes/ie_stats.js";
import { Button, ButtonFlags, ButtonState } from "../src/core/GUI/Button.js";
import { ControlAction } from "../src/core/GUI/Control.js";
import { GEM_KEY } from "../src/core/GUI/EventMgr.js";
import { ModalShadow } from "../src/core/GUI/Window.js";
import { Table } from "../src/core/Table.js";
import { openDualClassWindow } from "../src/GUIScripts/DualClass.js";

function control() {
	return {
		state: null,
		text: "",
		hotKey: null,
		picture: undefined,
		flags: [],
		actions: new Map(),
		setState(s) {
			this.state = s;
		},
		setText(t) {
			this.text = t;
		},
		// MakeDefault/MakeEscape from the real Button (GUIClasses.py:346–350)
		makeDefault: Button.prototype.makeDefault,
		makeEscape: Button.prototype.makeEscape,
		setHotKey(k) {
			this.hotKey = k;
		},
		setAction(kind, fn) {
			this.actions.set(kind, fn);
		},
		setFlags(f, op) {
			this.flags.push([f, op]);
		},
		setPicture(p) {
			this.picture = p;
		},
		frame: { x: 0, y: 0, w: 0, h: 0 },
		setFrame(r) {
			this.frame = r;
		},
		setFont(f) {
			this.font = f;
		},
	};
}

function fakeWindow() {
	const controls = new Map();
	let modal = 0;
	let closed = 0;
	return {
		controls,
		getControl: (id) => {
			if (!controls.has(id)) controls.set(id, control());
			return controls.get(id);
		},
		displayModal: (shadow) => {
			modal++;
			assert.equal(shadow, ModalShadow.Gray);
		},
		modal: () => modal,
		close: () => closed++,
		closed: () => closed,
	};
}

function fixture({ gameType = "bg2ee", withDualclas = true, window = fakeWindow() } = {}) {
	const dualclas = withDualclas ? new Table("2DA V1.0\n0\nFIGHTER MAGE THIEF\nKIT_A 1 1 1") : null;
	const sprite = { name: "NOPORTMD" };
	const svc = {
		gameType,
		// getImage is the ImageMgr lookup SpriteFromPy uses for the NOPORTMD fallback (CHU-49);
		// a BAM-only getAnySprite must not be consulted.
		gs: { getGame: () => null },
		getImage: (ref) => (ref === "NOPORTMD" ? sprite : null),
		getString: (ref) => `str:${ref}`,
		loadWindow: (id, pack) => {
			assert.deepEqual([id, pack], [5, "GUIREC"]);
			return window;
		},
		gameData: {
			loadTable: (name) => {
				if (name === "dualclas") return dualclas;
				if (name === "classes") return new Table("2DA V1.0\n0\nMULTI\nTHIEF *");
				if (name === "clastext") return new Table("2DA V1.0\n0\nCLASSID\nTHIEF 4");
				if (name === "kitlist") return new Table("2DA V1.0\n0\nROWNAME\n*\nKIT_A Kitted Thief");
				return null;
			},
			getAnySprite: () => {
				throw new Error("the portrait fallback goes through Button_SetPicture, not getAnySprite");
			},
		},
		classTables: {
			Classes: new Table("2DA V1.0\n0\nMULTI\nTHIEF *"),
			ClassText: new Table("2DA V1.0\n0\nCLASSID\nTHIEF 4"),
			KitList: new Table("2DA V1.0\n0\nROWNAME\n*\nKIT_A Kitted Thief"),
		},
	};
	const stats = new Map([
		[IE.IE_CLASS, 4],
		[IE.IE_KIT, 0],
		[IE.IE_TITLE1, 0],
		[IE.IE_MC_FLAGS, 0],
		[IE.IE_LEVEL, 1],
	]);
	const pc = {
		InParty: 1,
		getStat: (id) => stats.get(id) ?? 0,
		getShortName: () => "CHARNAME",
	};
	return { svc, pc, window, sprite };
}

test("the main window's five buttons are wired as upstream (:64–95)", () => {
	const f = fixture();
	const flow = openDualClassWindow(f.pc, f.svc);
	const c = f.window.controls;

	assert.equal(c.get(2).text, "str:11973", "Done");
	assert.equal(c.get(2).state, ButtonState.DISABLED, "Done starts off");
	assert.ok(c.get(2).actions.has(ControlAction.Click));

	assert.equal(c.get(1).text, "str:13727", "Cancel");
	assert.equal(c.get(1).state, ButtonState.UNPRESSED);
	assert.equal(c.get(1).hotKey, GEM_KEY.ESCAPE, "MakeEscape");

	assert.equal(c.get(3).text, "str:11959", "Class");
	assert.equal(c.get(3).state, ButtonState.UNPRESSED);
	assert.equal(c.get(3).hotKey, GEM_KEY.RETURN, "MakeDefault");

	assert.equal(c.get(4).text, "str:17372", "Skills");
	assert.equal(c.get(4).state, ButtonState.DISABLED, "skills gated behind a class pick");

	assert.equal(flow.step, 1, "DCMainStep starts at 1");
});

test("Back is enabled and wired in every game; only its text is BG2/EE-specific (:85–91)", () => {
	for (const [gameType, label] of [
		["bg2ee", "str:15416"],
		["bg2", "str:15416"],
	]) {
		const f = fixture({ gameType });
		openDualClassWindow(f.pc, f.svc);
		const back = f.window.controls.get(5);
		assert.equal(back.text, label, `${gameType} sets the Back text`);
		assert.equal(back.state, ButtonState.UNPRESSED, `${gameType} enables Back`);
		assert.ok(back.actions.has(ControlAction.Click), `${gameType} wires Back`);
	}

	// The other games skip SetText only: the button keeps its authored CHU label, but is enabled
	// and clickable — the port used to leave control 5 completely untouched here.
	const other = fixture({ gameType: "bg1" });
	openDualClassWindow(other.pc, other.svc);
	const back = other.window.controls.get(5);
	assert.equal(back.text, "", "no SetText outside BG2/EE");
	assert.equal(back.state, ButtonState.UNPRESSED, "but SetState (ENABLED) still runs");
	assert.ok(back.actions.has(ControlAction.Click), "and OnPress is still wired");
});

test("portrait, warning text and the two labels are set (:97–118)", () => {
	const f = fixture();
	openDualClassWindow(f.pc, f.svc);
	const c = f.window.controls;

	const picture = c.get(6);
	assert.equal(picture.state, ButtonState.LOCKED);
	assert.deepEqual(picture.flags, [[ButtonFlags.NO_IMAGE | ButtonFlags.PICTURE, 0]], "OP_SET");
	// DualClass.py:101 — GetPlayerPortrait(pc, 0)["Sprite"] is None without a portrait, and
	// SetPicture(None, "NOPORTMD") clears the button without trying the default
	// (GUIScript.cpp:3380–3382, CHU-51).
	assert.equal(
		picture.picture,
		null,
		"a None sprite clears the portrait; NOPORTMD is not consulted",
	);

	assert.equal(c.get(7).text, "str:10811", "the warning text");
	assert.equal(c.get(0x10000008).text, "CHARNAME", "the name label");
	assert.equal(typeof c.get(0x10000009).text, "string", "the class title label");
});

test("the class list is the table's column names and the window is shown modal", () => {
	const f = fixture();
	const flow = openDualClassWindow(f.pc, f.svc);

	assert.deepEqual(flow.classes, ["FIGHTER", "MAGE", "THIEF"]);
	assert.equal(f.window.modal(), 1, "shown with the gray shadow");
	assert.equal(f.window.closed(), 0);
});

test("a missing window or dualclas refuses loudly and returns null (rule 12)", () => {
	const noWindow = fixture();
	noWindow.svc.loadWindow = () => null;
	assert.equal(openDualClassWindow(noWindow.pc, noWindow.svc), null);

	const noTable = fixture({ withDualclas: false });
	assert.equal(openDualClassWindow(noTable.pc, noTable.svc), null);
	assert.equal(noTable.window.closed(), 1, "the half-built window is closed again");
});
