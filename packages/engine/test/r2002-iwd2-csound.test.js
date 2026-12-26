// SPDX-License-Identifier: GPL-2.0-or-later
// r2002 — iwd2/CSound.py (GUICG19): the voice-set page. Its laws are the `CHARSND` row
// order driving the previews (not the list's own order), the gender-dependent default set,
// the fact that selecting an entry *is* Play, and the wrapping cursor.

import assert from "node:assert/strict";
import test from "node:test";
import { Font } from "@gemrb-js/formats/core/GUI/TextSystem/Font.js";
import { LogLevel } from "@gemrb-js/formats/core/Logging/Logger.js";
import { addLogWriter, removeLogWriter } from "@gemrb-js/formats/core/Logging/Logging.js";
import { Region } from "@gemrb-js/formats/core/Region.js";
import { getPlatformFilesystem, setPlatformFilesystem } from "@gemrb-js/formats/core/System/VFS.js";
import { Button } from "../src/core/GUI/Button.js";
import { ControlAction } from "../src/core/GUI/Control.js";
import { TextArea } from "../src/core/GUI/TextArea.js";
import { WindowManager } from "../src/core/GUI/WindowManager.js";
import { getResourceDirectory } from "../src/core/Interface.js";
import { Table } from "../src/core/Table.js";
import {
	backPress,
	getSoundIndex,
	getVerbalConstants,
	nextPress,
	nextSound,
	onLoad,
	playPress,
	resetCSoundState,
	selectSound,
} from "../src/GUIScripts/iwd2/CSound.js";

function captureLogs(fn) {
	const lines = [];
	const writer = {
		writeLogMessage(m) {
			lines.push({ level: m.level, owner: m.owner ?? "", message: m.message ?? "" });
		},
		flush() {},
	};
	addLogWriter(writer);
	try {
		fn();
	} finally {
		removeLogWriter(writer);
	}
	return lines;
}

/** `charsnd.2da` — row names are the verbal-constant ids the page speaks in order. */
function charsndTable() {
	return new Table("2DA V1.0\n*\nFILE\n1 battle_cry\n2 attack\n3 pain");
}

function windowOf(id) {
	const manager = new WindowManager();
	const win = manager.createWindow(id, new Region(0, 0, 300, 240));
	const font = new Font(null, 10, 8);
	const list = new TextArea(font, new Region(10, 10, 200, 120));
	list.controlId = 45;
	win.addSubview(list);
	for (const cid of [0, 10, 47, 50]) {
		const button = new Button(new Region(10, cid, 80, 18));
		button.controlId = cid;
		win.addSubview(button);
	}
	let closed = 0;
	let focused = 0;
	win.close = () => {
		closed++;
	};
	win.focus = () => {
		focused++;
	};
	return {
		win,
		list,
		get closed() {
			return closed;
		},
		get focused() {
			return focused;
		},
	};
}

function scene({
	gender = 1,
	tables = new Map([["charsnd", charsndTable()]]),
	listText = "MALE005",
} = {}) {
	const log = { next: [], vars: [], sounds: [], verbals: [] };
	const page = windowOf(19);
	if (listText !== null) page.list.queryText = () => listText;
	const vars = new Map([["Slot", 1]]);
	const svc = {
		gameType: "iwd2",
		log,
		page,
		GetVar: (name) => (name === "Gender" ? gender : (vars.get(name) ?? null)),
		SetVar: (name, value) => {
			vars.set(name, value);
			log.vars.push([name, value]);
		},
		GetString: (ref) => `[${ref}]`,
		LoadTable: (name) => tables.get(String(name).toLowerCase()) ?? null,
		LoadWindow: (id) => (id === 19 ? page.win : null),
		SetNextScript: (name) => log.next.push(name),
		SetPlayerSound: (id, sound) => log.sounds.push([id, sound]),
		VerbalConstant: (id, index) => log.verbals.push([id, index]),
		gs: {
			getResourceDirectory: (type) =>
				getResourceDirectory(
					{
						config: { GamePath: "", GameSoundsPath: "sounds" },
						gameData: null,
						hasFeature: () => false,
					},
					type,
				),
		},
	};
	return svc;
}

/** The page lists the sound directories; an empty folder is enough for these pins. */
function withEmptySounds(fn) {
	const previous = getPlatformFilesystem();
	setPlatformFilesystem({
		listSync: () => [],
		isDirectorySync: () => true,
		existsSync: () => false,
	});
	try {
		return fn();
	} finally {
		setPlatformFilesystem(previous);
	}
}

test("CSound.py:17–55 — the CHARSND order, the gender default and the list wiring", () => {
	resetCSoundState();
	withEmptySounds(() => {
		const svc = scene({ gender: 2 });
		const ret = onLoad(svc);
		assert.equal(ret, svc.page.win);
		assert.deepEqual(
			getVerbalConstants(),
			["1", "2", "3"],
			":25 — the table's row names, in order",
		);
		assert.equal(getSoundIndex(), 0, ":25 — the cursor starts at the first entry");

		// :42–45 — a female character starts on the first female set, a male on 21.
		assert.deepEqual(svc.log.vars, [["Sound", 0]], "female: Sound = 0");
		assert.equal(svc.page.win.getControl(10).text, "[15416]");
		assert.equal(svc.page.win.getControl(0).text, "[36789]");
		assert.equal(svc.page.win.getControl(50).text, "[17236]");
		assert.equal(svc.page.win.getControl(47).text, "[17318]");
		assert.ok(svc.page.list.actions.get(ControlAction.Select), ":39 — OnSelect is wired");
		// :53 — Play is wired; the next test presses it, which is the only honest read. For real
		// Buttons the handler lives behind the event map, and performing the action is how
		// gui-paperdoll.test.js reads one too.
		assert.equal(svc.page.focused, 1, ":54");
	});

	resetCSoundState();
	withEmptySounds(() => {
		const male = scene({ gender: 1 });
		onLoad(male);
		assert.deepEqual(male.log.vars, [["Sound", 21]], "male: Sound = 21 (`:45`)");
	});
});

test("CSound.py:74–85 — Play writes the set and speaks the next CHARSND constant", () => {
	resetCSoundState();
	withEmptySounds(() => {
		const svc = scene({ gender: 1, listText: "FEMALE012" });
		onLoad(svc);
		svc.page.win.getControl(47).performAction(ControlAction.Click);
		assert.deepEqual(svc.log.sounds, [[1, "FEMALE012"]], ":80 — SetPlayerSound(Slot, choice)");
		assert.deepEqual(svc.log.verbals, [[1, 1]], ":82 — the first CHARSND row");
		assert.equal(getSoundIndex(), 1, ":84 — NextSound after speaking");

		svc.page.win.getControl(47).performAction(ControlAction.Click);
		assert.deepEqual(svc.log.verbals[1], [1, 2], "the cursor advances through the table");
	});
});

test("CSound.py:14 + GUIScript.cpp:13299 — a return visit keeps SoundIndex (module state, not reset by OnLoad)", () => {
	resetCSoundState();
	withEmptySounds(() => {
		const svc = scene({ gender: 1, listText: "FEMALE012" });
		onLoad(svc);
		svc.page.win.getControl(47).performAction(ControlAction.Click);
		assert.equal(getSoundIndex(), 1);
		const again = scene({ gender: 1, listText: "FEMALE012" });
		onLoad(again);
		assert.equal(getSoundIndex(), 1, "the re-imported module keeps its global");
		again.page.win.getControl(47).performAction(ControlAction.Click);
		assert.deepEqual(again.log.verbals, [[1, 2]], "the cycle resumes at the second CHARSND row");
	});
});

test("CSound.py:70–72 — selecting a list entry is the same as pressing Play", () => {
	resetCSoundState();
	withEmptySounds(() => {
		const svc = scene({ gender: 2, listText: "MALE005" });
		onLoad(svc);
		svc.page.list.performAction(ControlAction.Select);
		assert.deepEqual(svc.log.sounds, [[1, "MALE005"]]);
		assert.deepEqual(svc.log.verbals, [[1, 1]]);
		assert.equal(getSoundIndex(), 1);
		selectSound(svc);
		assert.deepEqual(svc.log.verbals[1], [1, 2]);
	});
});

test("CSound.py:87–92 — the preview cursor wraps at the table's size", () => {
	resetCSoundState();
	withEmptySounds(() => {
		const svc = scene();
		onLoad(svc);
		assert.equal(nextSound(), 1);
		assert.equal(nextSound(), 2);
		assert.equal(nextSound(), 0, ":90–91 — back to the first entry");
		assert.equal(getSoundIndex(), 0);
	});
});

test("CSound.py:57–68 — Back scraps the sound value, Done moves on to the name", () => {
	resetCSoundState();
	withEmptySounds(() => {
		const svc = scene();
		onLoad(svc);
		nextPress(svc);
		assert.deepEqual(svc.log.next, ["CharGen8"], ":67 — name");
		assert.equal(svc.page.closed, 1);
	});

	resetCSoundState();
	withEmptySounds(() => {
		const svc = scene();
		onLoad(svc);
		backPress(svc);
		assert.deepEqual(svc.log.next, ["Appearance"], ":60");
		assert.deepEqual(svc.log.vars.at(-1), ["Sound", 0], ":61 — scrapping the sound value");
		assert.equal(svc.page.closed, 1);
	});
});

test("CSound.py:24, :38 — a missing table or list is refused and named", () => {
	resetCSoundState();
	const noTable = scene({ tables: new Map() });
	const lines = captureLogs(() => assert.equal(onLoad(noTable), null));
	assert.ok(
		lines.some(
			(line) => line.level <= LogLevel.ERROR && /charsnd\.2da is not loaded/.test(line.message),
		),
		"the missing table is logged (rule 12)",
	);

	resetCSoundState();
	withEmptySounds(() => {
		const page = windowOf(19);
		const svc = scene();
		svc.LoadWindow = () => {
			const win = page.win;
			const original = win.getControl.bind(win);
			win.getControl = (id) => (id === 45 ? null : original(id));
			return win;
		};
		const listLines = captureLogs(() => assert.equal(onLoad(svc), null));
		assert.ok(
			listLines.some(
				(line) => line.level <= LogLevel.ERROR && /has no sound list/.test(line.message),
			),
			"the missing list is logged",
		);
	});
});
