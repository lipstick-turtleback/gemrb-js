// r1648 pins — the wave-10 audit's HIGH findings (docs/engine/archive/audits/audit-wave10-report.md):
//  W10-PLG-2  MUSImporter `@`-alias stored the {value,consumed} record instead of .value
//  W10-GUISB-1 Button.MakeEscape/MakeDefault did not exist (StartOpt Options page threw)
//  W10-GUISA-1 an occupied inventory slot's tooltip was a raw StrRef number
//  W10-SVC-1  the TLK search path ignored config.GameLanguagePath
//  W10-PLG-1  TLKImporter.GetString had no `type & 2` sound branch
//  W10-ITEM-1 SetupHP ignored the kit hpclass.2da row
//  W10-FXA-1  GameData's ScriptedAnimation seams (audio / getPalette16 / getDictionary)
// SPDX-License-Identifier: GPL-2.0-or-later

import assert from "node:assert/strict";
import test from "node:test";
import { Region } from "@gemrb-js/formats/core/Region.js";
import { STRING_FLAGS } from "@gemrb-js/formats/core/StringMgr.js";
import { IE } from "@gemrb-js/formats/includes/ie_stats.js";
import { TLKImporter } from "@gemrb-js/formats/plugins/TLKImporter/TLKImporter.js";
import { buildTlk, memoryRandomAccess } from "@gemrb-js/formats/testing/fixtures";
import { createGameDataServices, createTlkStringCache } from "../src/boot.js";
import { setupHP } from "../src/core/CharGen.js";
import { Button } from "../src/core/GUI/Button.js";
import { GEM_KEY } from "../src/core/GUI/EventMgr.js";
import {
	getAudioPlayback,
	getAudioSettings,
	getStrrefHandle,
	setAudioPlayback,
	setAudioSettings,
	setStrrefHandle,
} from "../src/core/Interface.js";
import { updateInventorySlot } from "../src/GUIScripts/InventoryCommon.js";

// ---------- W10-PLG-2: `pls.PLLoop = pls.PLTag` (MUSImporter.cpp:108–110) ----------

function musReader(lines) {
	let i = 0;
	return { readLine: () => (i < lines.length ? lines[i++] : null) };
}

test("r1648 W10-PLG-2: the '@' alias copies the tag STRING into PLLoop (MUSImporter.cpp:112)", async () => {
	const { MUSImporter } = await import("@gemrb-js/formats/plugins/MUSImporter/MUSImporter.js");
	const mus = new MUSImporter({
		services: {
			// file, tag, '@' alias, then the loop slot is the tag itself
			// the '@' is a separate token AFTER the tag: fillVar eats a glued "@"
			// (MUSImporter.cpp:55–63), so upstream's alias branch needs the blank
			openPlaylist: () => musReader(["P", "1", "mx0000 intro @ end"]),
			getSound: () => null,
			audioDriverName: "sdl",
		},
		gamePath: "game",
	});
	mus.plName = "zzz";
	assert.equal(mus.openPlaylist("t"), true);
	const entry = mus.playlist[0];
	assert.equal(entry.PLTag, "intro");
	// before the fix this stored the {value, consumed} record and the MUS_SIZE cap
	// two lines later threw `pls.PLLoop.slice is not a function` on real data
	assert.equal(entry.PLLoop, "intro", "PLLoop = PLTag, not the token record");
	assert.equal(entry.PLEnd, "end");
});

// ---------- W10-GUISB-1: MakeDefault/MakeEscape (GUIClasses.py:349–353) ----------

test("r1648 W10-GUISB-1: Button.makeEscape/makeDefault bind GEM_ESCAPE/GEM_RETURN as SetHotKey does", () => {
	const button = new Button(new Region(0, 0, 32, 32));
	const local = [];
	const global = [];
	button.window = {
		registerHotKeyCallback: (fn, key) => (local.push(key), true),
		unRegisterHotKeyCallback: () => {},
	};
	button.getWindow = () => ({
		manager: { events: { registerHotKeyCallback: (fn, key) => (global.push(key), true) } },
	});
	assert.equal(button.makeEscape(), true);
	assert.deepEqual(button.hotKey, { key: GEM_KEY.ESCAPE, mod: 0, global: false });
	assert.deepEqual(local, [GEM_KEY.ESCAPE]);
	assert.equal(button.makeDefault(), true);
	assert.deepEqual(button.hotKey, { key: GEM_KEY.RETURN, mod: 0, global: false });
	// MakeDefault(True) — SetHotKey(GEM_RETURN, 0, True): the EventMgr table
	assert.equal(button.makeDefault(true), true);
	assert.deepEqual(button.hotKey, { key: GEM_KEY.RETURN, mod: 0, global: true });
	assert.deepEqual(global, [GEM_KEY.RETURN]);
});

// ---------- W10-GUISA-1: the slot tooltip resolves its strref ----------

function slotSvc(item) {
	return {
		getFont: () => null,
		gameType: "bg2",
		isPST: false,
		isAnyEE: false,
		gs: {
			// the Python binding resolves an integer through Interface::GetString
			// (GUIScript.cpp:1431–1447)
			getString: (ref) => ({ 100: "Long Sword", 200: "Long Sword +1" })[ref] ?? "",
			getVar: () => 0,
			gameData: {
				getItem: () => item,
				getAnySprite: () => null,
				freeItem: () => {},
				getItemSound: () => null,
			},
			itemTypes: { canUseItemType: () => 0, checkItemType: () => false },
		},
	};
}

function item(over = {}) {
	return {
		ItemIcon: "ICON",
		ItemName: 100,
		ItemNameIdentified: 200,
		LoreToID: 10,
		MaxStackAmount: 1,
		extHeaders: [],
		getItemName(identified) {
			return identified ? this.ItemNameIdentified : this.ItemName;
		},
		...over,
	};
}

test("r1648 W10-GUISA-1: an occupied slot's tooltip is the item NAME, not its string reference (InventoryCommon.py:1120–1124)", () => {
	const button = new Button(new Region(0, 0, 32, 32));
	updateInventorySlot(
		slotSvc(item()),
		button,
		{ ItemResRef: "SW1H01", Flags: 0, Usages0: 1 },
		"inventory",
		{},
	);
	assert.equal(button.tooltip, "Long Sword", "unidentified → ItemName");
	updateInventorySlot(
		slotSvc(item({ LoreToID: 0 })),
		button,
		{ ItemResRef: "SW1H01", Flags: 0, Usages0: 1 },
		"inventory",
		{},
	);
	// LoreToID 0 → the item auto-identifies before the tooltip is chosen (:1116–1119)
	assert.equal(button.tooltip, "Long Sword +1", "a mundane item auto-identifies (:1117)");
	const identified = new Button(new Region(0, 0, 32, 32));
	updateInventorySlot(
		slotSvc(item()),
		identified,
		{ ItemResRef: "SW1H01", Flags: 1, Usages0: 1 }, // IE_INV_ITEM.IDENTIFIED
		"inventory",
		{},
	);
	assert.equal(identified.tooltip, "Long Sword +1", "identified → ItemNameIdentified");
});

// ---------- W10-SVC-1: the TLK path honours GameLanguagePath ----------

test("r1648 W10-SVC-1: <GameLanguagePath>/dialog.tlk is probed, not a hardcoded lang/en_US (Interface.cpp:502–512)", () => {
	const bytes = buildTlk({ strings: [{ text: "Erster" }, { text: "Zweiter" }] });
	const opened = [];
	const filesystem = {
		openSync(path) {
			opened.push(path);
			if (path !== "lang/de_DE/dialog.tlk") throw new Error("missing");
			return memoryRandomAccess(path, bytes);
		},
	};
	const cache = createTlkStringCache(filesystem, { languagePath: "lang/de_DE" });
	assert.equal(cache.getString(0), "Erster");
	assert.deepEqual(opened, ["dialog.tlk", "lang/de_DE/dialog.tlk"]);
	// a trailing slash in the config must not produce a double separator
	const slash = createTlkStringCache(
		{
			openSync: (p) =>
				p === "lang/de_DE/dialog.tlk"
					? memoryRandomAccess(p, bytes)
					: (() => {
							throw new Error("no");
						})(),
		},
		{ languagePath: "lang/de_DE/" },
	);
	assert.equal(slash.getString(1), "Zweiter");
});

test("r1648 W10-SVC-1: no TLK at all is an ERROR (Interface.cpp:510–512 throws)", () => {
	const lines = [];
	const logger = {
		// logTo calls logger.error(owner, "{}", message) (MainLogger.js:548–557)
		error: (owner, _fmt, msg) => lines.push(`ERROR ${owner}: ${msg}`),
		warning: (owner, _fmt, msg) => lines.push(`WARNING ${owner}: ${msg}`),
		debug: () => {},
	};
	const cache = createTlkStringCache(
		{
			openSync: () => {
				throw new Error("missing");
			},
		},
		{ logger, languagePath: "lang/fr_FR" },
	);
	assert.equal(cache.getString(5), "");
	assert.match(lines.join("\n"), /ERROR boot: no dialog\.tlk found/);
	assert.match(lines.join("\n"), /lang\/fr_FR\/dialog\.tlk/);
});

// ---------- W10-PLG-1: the `type & 2` sound branch (TLKImporter.cpp:401–415) ----------

function tlkImporterWith(entry) {
	return new TLKImporter({
		getEntry: (ref) => (ref === 7 ? entry : null),
		audio: { getAudioSettings, getAudioPlayback, setStrrefHandle },
		getTokenDictionary: () => new Map(),
	});
}

test("r1648 W10-PLG-1: a sound-flagged entry plays on SOUND and stores core->strrefHandle", () => {
	const played = [];
	const handle = { stop() {}, isPlaying: () => true };
	setAudioPlayback({
		play: (res, config) => (played.push(["play", res, config]), handle),
		playSpeech: (res, config, interrupt) => played.push(["speech", res, interrupt]),
	});
	const tlk = tlkImporterWith({ text: "Hello", flags: 3, soundRef: "HELLO01" });
	setStrrefHandle(null);
	tlk.getString(7, STRING_FLAGS.SOUND);
	assert.equal(played.length, 1);
	assert.deepEqual(played[0].slice(0, 2), ["play", "HELLO01"]);
	assert.equal(getStrrefHandle(), handle, "Interface.h:372 keeps the one-shot handle");
});

test("r1648 W10-PLG-1: SPEECH rides the speech channel, interrupt = !ALLOW_ZERO, and clears the handle", () => {
	const calls = [];
	setAudioPlayback({
		play: () => null,
		playSpeech: (res, config, interrupt) => calls.push([res, interrupt]),
	});
	const tlk = tlkImporterWith({ text: "Hello", flags: 3, soundRef: "DLG001" });
	setStrrefHandle({ stop() {} });
	tlk.getString(7, STRING_FLAGS.SOUND | STRING_FLAGS.SPEECH);
	assert.deepEqual(calls, [["DLG001", true]], "no ALLOW_ZERO → interrupt");
	assert.equal(getStrrefHandle(), null);
	tlk.getString(7, STRING_FLAGS.SOUND | STRING_FLAGS.SPEECH | STRING_FLAGS.ALLOW_ZERO);
	assert.deepEqual(calls.at(-1), ["DLG001", false], "ALLOW_ZERO → no interrupt");
});

test("r1648 W10-PLG-1: no SOUND flag, a text-only entry, or a missing sound ref plays nothing", () => {
	let played = 0;
	setAudioPlayback({
		play: () => (played++, null),
		playSpeech: () => played++,
	});
	tlkImporterWith({ text: "Hello", flags: 3, soundRef: "HELLO01" }).getString(7, 0);
	assert.equal(played, 0, "SOUND not requested");
	tlkImporterWith({ text: "Hello", flags: 1, soundRef: "" }).getString(7, STRING_FLAGS.SOUND);
	assert.equal(played, 0, "no sound in the entry");
	setAudioPlayback(null);
});

// ---------- W10-ITEM-1: the kit hpclass row (LUCommon.py:389–403) ----------

/** kitlist + classes + hpclass stand-ins; each class die is its own table. */
function kitTables({ kitRow = null, className = "FIGHTER", classId = 2 } = {}) {
	const kitList = kitRow
		? {
				getRowName: (i) => (i === 1 ? "DWARVEN_DEFENDER" : ""),
				queryField: (row, col) => (col === "ROWNAME" ? (kitRow.name ?? "DWARVEN_DEFENDER") : ""),
				queryFieldSigned: (row, col) => (col === "CLASS" ? kitRow.classId : 0),
				findTableValue: () => 1, // the kit id resolves to row 1
			}
		: null;
	return {
		hpclass: {
			queryField: (row) =>
				row === "DWARVEN_DEFENDER" ? "hp_barb" : row === "FIGHTER" ? "hp_war" : "",
		},
		hpconbon: { queryFieldSigned: () => 1 },
		hp_war: {
			getRowCount: () => 4,
			queryFieldSigned: (row, col) => (col === 0 ? 10 : col === 1 ? 1 : 0),
		},
		hp_barb: {
			getRowCount: () => 4,
			queryFieldSigned: (row, col) => (col === 0 ? 12 : col === 1 ? 1 : 0),
		},
		classes: {
			getRowIndex: (name) => (name === className ? 0 : -1),
		},
		kitlist: kitList,
		classId,
	};
}

function kitGameData(t) {
	const known = {
		hpclass: t.hpclass,
		hpconbon: t.hpconbon,
		classes: t.classes,
		kitlist: t.kitlist,
		hp_war: t.hp_war,
		hp_barb: t.hp_barb,
	};
	return { loadTable: (name) => known[name] ?? null };
}

function kitActor(kit) {
	const actor = new (class {})(undefined);
	// only the two Actor methods SetupHP asks for
	actor.getStat = (stat) => (stat === IE.IE_KIT ? kit : 10);
	actor.getBase = () => 0;
	actor.setBase = () => {};
	actor.isDualClassed = () => false;
	return actor;
}

const ONE_LEVEL = [{ name: "FIGHTER", level: 2, diff: 1 }];
const TABLES = { className2ID: { FIGHTER: 2 } };

test("r1648 W10-ITEM-1: an EE kit with its own hpclass row gains the kit die (DWARVEN_DEFENDER → HPBARB)", () => {
	const t = kitTables({ kitRow: { classId: 2 } });
	const gained = setupHP(kitActor(1), kitGameData(t), TABLES, {
		classes: ONE_LEVEL,
		isAnyEE: true,
		maximumHP: true,
	});
	assert.equal(gained, 12, "d12 from hp_barb, not the fighter's d10 — and not 0");
});

test("r1648 W10-ITEM-1: the same character on a classic game keeps the base class die", () => {
	const t = kitTables({ kitRow: { classId: 2 } });
	const gained = setupHP(kitActor(1), kitGameData(t), TABLES, {
		classes: ONE_LEVEL,
		isAnyEE: false, // GameCheck.IsAnyEE gates the kit row (LUCommon.py:390)
		maximumHP: true,
	});
	assert.equal(gained, 10, "hp_war");
});

test("r1648 W10-ITEM-1: a kit list row whose CLASS is another class never borrows the die", () => {
	const t = kitTables({ kitRow: { classId: 5 } }); // cleric kit, fighter character
	const gained = setupHP(kitActor(1), kitGameData(t), TABLES, {
		classes: ONE_LEVEL,
		isAnyEE: true,
		maximumHP: true,
	});
	assert.equal(gained, 10, "classNameId 2 !== 5 → FIGHTER's hp_war");
});

test("r1648 W10-ITEM-1: a kit that IS a classes.2da row (barbarian kit) uses it on every game", () => {
	const t = kitTables({ kitRow: { name: "BARBARIAN", classId: 2 }, className: "BARBARIAN" });
	t.hpclass = {
		queryField: (row) => (row === "BARBARIAN" ? "hp_barb" : row === "FIGHTER" ? "hp_war" : ""),
	};
	const gained = setupHP(
		kitActor(1),
		kitGameData(t),
		{ className2ID: { BARBARIAN: 2 } },
		{
			classes: [{ name: "BARBARIAN", level: 2, diff: 1 }],
			isAnyEE: false, // LUCommon.py:366–371 is not EE-gated
			maximumHP: true,
		},
	);
	assert.equal(gained, 12, "the kit row name stands in for the class row");
});

// ---------- W10-FXA-1: the ScriptedAnimation seams ----------

test("r1648 W10-FXA-1: createGameDataServices defines audio / getPalette16 / getDictionary", () => {
	const services = createGameDataServices(
		{ scheduler: null, compression: null, peekTable: () => null },
		{},
	);
	assert.equal(typeof services.getPalette16, "function");
	assert.equal(typeof services.getDictionary, "function");
	assert.ok(services.audio && typeof services.audio === "object");
	// they are live core-> seams, not frozen copies: the audio trio resolves from
	// Interface's holders (Interface.cpp:1145; AudioSettings.cpp:105–234)
	assert.equal(services.getDictionary(), services.getDictionary());
	setAudioSettings(null);
	assert.equal(services.audio.settings, null);
});
