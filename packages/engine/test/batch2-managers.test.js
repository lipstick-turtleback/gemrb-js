// Batch 2 breadth-first manager contracts (round 378): the abstract loader
// interfaces mirroring GemRB core/{Plugin,DialogMgr,SaveGameMgr,MapMgr,
// SymbolMgr,ProjectileMgr}.h. Pins the inheritance roots, the abstract-method
// throws, the SaveGameMgr version default, and that a concrete subclass can
// fulfill the contract.
// SPDX-License-Identifier: GPL-2.0-or-later

import assert from "node:assert/strict";
import test from "node:test";

import {
	DialogMgr,
	GAMVersion,
	ImporterBase,
	MapMgr,
	Plugin,
	ProjectileMgr,
	SaveGameMgr,
	SymbolMgr,
} from "../src/index.js";

const throwsAbstract = (fn) => assert.throws(fn, /abstract/);

// ── Plugin (Plugin.h) ───────────────────────────────────────────────────────

test("Plugin is an instantiable empty base (Plugin.h:31–34)", () => {
	const p = new Plugin();
	assert.ok(p instanceof Plugin);
});

// ── DialogMgr (DialogMgr.h) ─────────────────────────────────────────────────

test("DialogMgr extends ImporterBase and its methods are abstract (DialogMgr.h:14–18)", () => {
	const m = new DialogMgr();
	assert.ok(m instanceof ImporterBase);
	throwsAbstract(() => m.getDialog());
	throwsAbstract(() => m.getCondition("cond"));
});

// ── SaveGameMgr (SaveGameMgr.h) ─────────────────────────────────────────────

test("SaveGameMgr extends ImporterBase and its methods are abstract (SaveGameMgr.h:12–18)", () => {
	const m = new SaveGameMgr();
	assert.ok(m instanceof ImporterBase);
	throwsAbstract(() => m.loadGame({}));
	throwsAbstract(() => m.getStoredFileSize({}));
	throwsAbstract(() => m.putGame({}, {}));
});

test("SaveGameMgr.loadGame contract default is GAMVersion.GemRB (SaveGameMgr.h:14)", () => {
	// JS default args bind to the concrete override (C++ binds them statically
	// to the base declaration), so a concrete loader re-declares the upstream
	// default; pin that contract value here.
	let seen;
	class Concrete extends SaveGameMgr {
		loadGame(newGame, verOverride = GAMVersion.GemRB) {
			seen = verOverride;
			return newGame;
		}
	}
	const m = new Concrete();
	m.loadGame({});
	assert.equal(seen, GAMVersion.GemRB);
	m.loadGame({}, GAMVersion.GemRB);
	assert.equal(seen, GAMVersion.GemRB);
});

// ── MapMgr (MapMgr.h) ───────────────────────────────────────────────────────

test("MapMgr extends ImporterBase and its methods are abstract (MapMgr.h:25–32)", () => {
	const m = new MapMgr();
	assert.ok(m instanceof ImporterBase);
	throwsAbstract(() => m.changeMap({}, true));
	throwsAbstract(() => m.getMap("AR0100", false));
	throwsAbstract(() => m.getStoredFileSize({}));
	throwsAbstract(() => m.putArea({}, {}));
});

// ── SymbolMgr (SymbolMgr.h) ─────────────────────────────────────────────────

test("SymbolMgr extends Plugin and its methods are abstract (SymbolMgr.h:27–40)", () => {
	const m = new SymbolMgr();
	assert.ok(m instanceof Plugin);
	throwsAbstract(() => m.open({}));
	throwsAbstract(() => m.getValue("STR"));
	throwsAbstract(() => m.getStringIndex(0));
	throwsAbstract(() => m.getValueIndex(0));
	throwsAbstract(() => m.findValue(1));
	throwsAbstract(() => m.findString("STR"));
	throwsAbstract(() => m.addSymbol("STR", 1));
	throwsAbstract(() => m.getSize());
	throwsAbstract(() => m.getHighestValue());
});

test("a concrete SymbolMgr fulfills the contract (both GetValue directions)", () => {
	class Ids extends SymbolMgr {
		constructor() {
			super();
			this.symbols = new Map([
				["ALPHA", 1],
				["BETA", 2],
			]);
		}
		getValue(key) {
			// SymbolMgr.h:31–32 — string→value, int→string.
			if (typeof key === "string") return this.symbols.get(key) ?? -1;
			for (const [name, val] of this.symbols) if (val === key) return name;
			return "";
		}
		getSize() {
			return this.symbols.size;
		}
	}
	const m = new Ids();
	assert.equal(m.getValue("ALPHA"), 1);
	assert.equal(m.getValue(2), "BETA");
	assert.equal(m.getSize(), 2);
});

// ── ProjectileMgr (ProjectileMgr.h) ─────────────────────────────────────────

test("ProjectileMgr extends Plugin and its methods are abstract (ProjectileMgr.h:15–19)", () => {
	const m = new ProjectileMgr();
	assert.ok(m instanceof Plugin);
	throwsAbstract(() => m.open({}));
	throwsAbstract(() => m.getProjectile({}));
});
