// Batch 7 breadth-first services (round 383): Timer (repeating/one-shot
// firing), StringMgr (TLK contract + StringBlock + STRING_FLAGS), and KeyMap
// (INI keymap parse + key/name resolution). Pins the repeats countdown, the
// SetInterval fire-date shift, the abstract TLK contract, and the KeyMap
// reserved/unmappable/multi-char skips + group-gated resolution.
// SPDX-License-Identifier: GPL-2.0-or-later

import assert from "node:assert/strict";
import test from "node:test";

import {
	KeyMap,
	Plugin,
	STRING_FLAGS,
	StringBlock,
	StringMgr,
	Table,
	Timer,
} from "../src/index.js";

const throwsAbstract = (fn) => assert.throws(fn, /abstract/);

// ── Timer (Timer.h) ─────────────────────────────────────────────────────────

test("Timer fires at the fire date, not before (Timer.h:26–51)", () => {
	let fires = 0;
	const t = new Timer(
		100,
		() => fires++,
		-1,
		() => 0,
	);
	assert.equal(t.isRunning(), true);
	t.update(99);
	assert.equal(fires, 0);
	t.update(100);
	assert.equal(fires, 1);
});

test("Timer repeats=-1 keeps running (Timer.h:55–59)", () => {
	let fires = 0;
	const t = new Timer(
		100,
		() => fires++,
		-1,
		() => 0,
	);
	t.update(100);
	t.update(100);
	assert.equal(fires, 2);
	assert.equal(t.isRunning(), true);
});

test("Timer repeats>0 counts down then invalidates (Timer.h:55–62)", () => {
	let fires = 0;
	const t = new Timer(
		100,
		() => fires++,
		2,
		() => 0,
	);
	t.update(100); // fire 1, repeats 2→1
	t.update(100); // fire 2, repeats 1→0
	assert.equal(t.isRunning(), true);
	t.update(100); // fire 3, repeats==0 → invalidate
	assert.equal(fires, 3);
	assert.equal(t.isRunning(), false);
});

test("Timer repeats=0 is one-shot (Timer.h:60–62)", () => {
	let fires = 0;
	const t = new Timer(
		100,
		() => fires++,
		0,
		() => 0,
	);
	t.update(100);
	assert.equal(fires, 1);
	assert.equal(t.isRunning(), false);
});

test("Timer SetInterval shifts the fire date by the delta (Timer.h:45–49)", () => {
	let fires = 0;
	const t = new Timer(
		100,
		() => fires++,
		-1,
		() => 0,
	);
	t.setInterval(200); // fireDate 100 += (200-100) → 200
	t.update(150);
	assert.equal(fires, 0);
	t.update(200);
	assert.equal(fires, 1);
});

test("Timer Invalidate stops it (Timer.h:66–70)", () => {
	const t = new Timer(
		100,
		() => {},
		-1,
		() => 0,
	);
	t.invalidate();
	assert.equal(t.isRunning(), false);
});

// ── StringMgr (StringMgr.h) ─────────────────────────────────────────────────

test("StringBlock holds text + sound; STRING_FLAGS values (StringMgr.h:27–49)", () => {
	const b = new StringBlock("hello", "SND01");
	assert.equal(b.text, "hello");
	assert.equal(b.Sound, "SND01");
	assert.equal(STRING_FLAGS.NONE, 0);
	assert.equal(STRING_FLAGS.STRREFON, 1);
	assert.equal(STRING_FLAGS.SOUND, 2);
	assert.equal(STRING_FLAGS.SPEECH, 4);
	assert.equal(STRING_FLAGS.ALLOW_ZERO, 8);
	assert.equal(STRING_FLAGS.RESOLVE_TAGS, 16);
	assert.equal(STRING_FLAGS.STRREFOFF, 256);
});

test("StringMgr extends Plugin; its methods are abstract (StringMgr.h:55–66)", () => {
	const m = new StringMgr();
	assert.ok(m instanceof Plugin);
	throwsAbstract(() => m.openAux());
	throwsAbstract(() => m.closeAux());
	throwsAbstract(() => m.open({}));
	throwsAbstract(() => m.getString(1));
	throwsAbstract(() => m.getStringBlock(1));
	throwsAbstract(() => m.updateString(1, "x"));
	throwsAbstract(() => m.hasAltTLK());
	throwsAbstract(() => m.getNextStrRef());
});

// ── KeyMap (KeyMap.cpp) ─────────────────────────────────────────────────────

const keyTable = new Table(
	"2DA V1.0\n*\nMODULE FUNCTION GROUP\nDefault GUIDEFAULT DefaultFunc 0\ninventory GUIINV OpenInventory 1",
);
const iniLines = [
	"inventory=i",
	"options=o",
	"# comment",
	"reserved=f1",
	"multi=win1",
	"unmappable9=z",
	"empty=",
];
const makeKeyMap = (calls) =>
	new KeyMap({
		loadTable: () => keyTable,
		getIniLines: () => iniLines,
		runFunction: (m, f) => calls.push([m, f]),
	});

test("InitializeKeyMap registers by key and name; table row overrides default (KeyMap.cpp:62–75)", () => {
	const km = makeKeyMap([]);
	assert.equal(km.initializeKeyMap("keymap.ini", "keymap"), true);
	const inv = km.lookupFunction("i");
	assert.equal(inv.moduleName, "GUIINV");
	assert.equal(inv.function, "OpenInventory");
	assert.equal(inv.group, 1);
	assert.equal(inv.key, "i".charCodeAt(0));
	assert.equal(km.lookupFunction("inventory"), inv, "registered under name too");
	const opt = km.lookupFunction("o");
	assert.equal(opt.moduleName, "GUIDEFAULT", "options not in table → default");
	assert.equal(opt.group, 0);
});

test("InitializeKeyMap skips reserved/multi-char/unmappable/empty (KeyMap.cpp:49–59)", () => {
	const km = makeKeyMap([]);
	km.initializeKeyMap("keymap.ini", "keymap");
	assert.equal(km.lookupFunction("f1"), null, "reserved val skipped");
	assert.equal(km.lookupFunction("win1"), null, "multi-char val skipped");
	assert.equal(km.lookupFunction("z"), null, "unmappable key skipped");
});

test("InitializeKeyMap fails without a table or config (KeyMap.cpp:14–27)", () => {
	assert.equal(new KeyMap({ loadTable: () => null }).initializeKeyMap("i", "k"), false);
	assert.equal(
		new KeyMap({ loadTable: () => keyTable, getIniLines: () => null }).initializeKeyMap("i", "k"),
		false,
	);
});

test("ResolveName is group-gated and runs the function (KeyMap.cpp:108–120)", () => {
	const calls = [];
	const km = makeKeyMap(calls);
	km.initializeKeyMap("keymap.ini", "keymap");
	assert.equal(km.resolveName("inventory", 1), true);
	assert.deepEqual(calls, [["GUIINV", "OpenInventory"]]);
	assert.equal(km.resolveName("inventory", 0), false, "group mismatch");
	assert.equal(km.resolveName("unknown", 1), false);
});

test("ResolveKey uses the low byte of the key code (KeyMap.cpp:94–106)", () => {
	const calls = [];
	const km = makeKeyMap(calls);
	km.initializeKeyMap("keymap.ini", "keymap");
	assert.equal(km.resolveKey("i".charCodeAt(0), 1), true);
	assert.equal(km.resolveKey(0x1234, 1), false, "low byte 0x34 ('4') unmapped");
});

test("a row moves to another key, and the row that held it keeps only its name (ASSIGNKEYS-1)", () => {
	const calls = [];
	const km = makeKeyMap(calls);
	km.initializeKeyMap("keymap.ini", "keymap");
	const code = (key) => key.charCodeAt(0);
	assert.equal(km.assign("Inventory", code("o")), true);
	assert.equal(km.lookupFunction("i"), null, "the old key is free");
	assert.equal(km.lookupFunction("options").key, 0, "the former owner has no key");
	assert.equal(km.resolveKey(code("o"), 1), true);
	assert.deepEqual(calls, [["GUIINV", "OpenInventory"]]);
	assert.equal(km.assign("options", 0), true, "clearing a row without a key leaves the others");
	assert.equal(km.lookupFunction("o").function, "OpenInventory");
	assert.equal(km.assign("no_such_row", code("x")), false);
});
