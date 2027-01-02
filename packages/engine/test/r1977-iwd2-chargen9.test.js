// SPDX-License-Identifier: GPL-2.0-or-later
// r1977 — iwd2/CharGen9.py: the last character-generation page. Pins the finalisation
// sequence (resistances, race, saves, hp, staff, reputation, gold, level, xp, biography),
// the GUICG 51 bio editor, and the facade law that a `GemRB.*` binding takes a global id.

import assert from "node:assert/strict";
import test from "node:test";
import { IE } from "@gemrb-js/formats/includes/ie_stats.js";
import { Button, ButtonState } from "../src/core/GUI/Button.js";
import { ControlAction } from "../src/core/GUI/Control.js";
import { ModalShadow } from "../src/core/GUI/Window.js";
import {
	getCommonTables,
	loadCommonTables,
	resetCommonTables,
} from "../src/GUIScripts/CommonTables.js";
import * as CharGen9 from "../src/GUIScripts/iwd2/CharGen9.js";
import { getPersistButtons } from "../src/GUIScripts/iwd2/CharOverview.js";
import { Feat } from "../src/includes/ie_feats.js";
import { actorOf, installPythonBindings, PY_BINDINGS } from "../src/plugins/GUIScript/GUIScript.js";
import { resolveGuiScriptModule } from "../src/plugins/GUIScript/ScriptModules.js";

/* ------------------------------------------------------------------ tables */

/** A 2DA stand-in: rows by name (or index), columns by name (or index). */
function table(rows, columns = null) {
	const names = Object.keys(rows);
	const cols = columns ?? [
		...new Set(names.flatMap((n) => Object.keys(rows[n]).filter((k) => Number.isNaN(Number(k))))),
	];
	return {
		rows,
		names,
		cols,
		getRowCount: () => names.length,
		getRowName: (i) => names[i] ?? null,
		getRowIndex: (name) => {
			const i = names.indexOf(String(name));
			return i < 0 ? Number.MAX_SAFE_INTEGER : i;
		},
		getColumnIndex: (name) => {
			const i = cols.indexOf(String(name));
			return i < 0 ? Number.MAX_SAFE_INTEGER : i;
		},
		queryField: (row, col) => {
			const key = typeof row === "number" ? (names[row] ?? row) : row;
			const cell = rows[key];
			if (cell === undefined) return "";
			// callers pass a column index (Table.queryField) or a name (a raw row read)
			const name = typeof col === "number" ? cols[col] : col;
			const value = (name !== undefined ? cell[name] : undefined) ?? cell[col] ?? cell[String(col)];
			return value === undefined ? "" : value;
		},
		findTableValue: (col, value) => {
			for (let i = 0; i < names.length; i++) if (rows[names[i]][col] === value) return i;
			return -1;
		},
	};
}

/** Empty table that answers everything with 0/"" — the tables a test does not care about. */
const empty = () => table({});

function installTables(overrides = {}) {
	resetCommonTables();
	loadCommonTables({
		gameType: "iwd2",
		hasResource: () => false,
		loadTable: (name) => overrides[name] ?? empty(),
	});
	return getCommonTables();
}

/* --------------------------------------------------------------------- svc */

function actor({ stats = {}, feats = [], state = {}, classId = 2 } = {}) {
	const base = { [IE.IE_CLASS]: classId, [IE.IE_RACE]: 1, ...stats };
	const record = [];
	const store = new Map();
	const actorStub = {
		record,
		Base: base,
		StrRefs: {},
		PCStats: null,
		Pos: { x: 0, y: 0 },
		getStat: (id) => base[id] ?? 0,
		getBase: (id) => base[id] ?? 0,
		setBase: (id, v) => {
			base[id] = v;
		},
		setBaseNoPCF: (id, v) => {
			base[id] = v;
		},
		createDerivedStats: () => {},
		applyExtraSettings: () => {},
		AC: {
			SetNatural(v) {
				base[IE.IE_ARMORCLASS] = v;
			},
		},
		ToHit: {
			SetBase(v) {
				base[IE.IE_TOHIT] = v;
			},
		},
		getFeat: (feat) => (feats.includes(feat) ? 1 : 0),
		setName: (name, which = 0) => record.push(["setName", name, which]),
		setPortrait: (ref, which) => record.push(["setPortrait", ref, which]),
		updateAnimationID: () => 0,
		reinitQuickSlots: () => {},
		getCurrentArea: () => null,
		getSkill: () => 0,
		store,
		spellbook: {
			learned: [],
			chargeAllSpells() {
				record.push(["chargeAllSpells"]);
			},
			getKnownSpellsCount: () => 0,
			getKnownSpell: () => null,
			memorizeSpell: () => {},
			knowSpell: () => false,
			removeSpell: (ref) => record.push(["removeSpell", ref]),
		},
		learnSpell(ref) {
			record.push(["learnSpell", ref]);
			return 0;
		},
		inventory: {},
		state,
	};
	return actorStub;
}

/**
 * The GemRB facade as the window scripts see it: the upstream-named bindings installed
 * over a spy service, so the global-id law is exercised rather than mocked away.
 */
function spySvc({ win = null, vars = {}, tokens = {}, pc = null } = {}) {
	const calls = [];
	const varMap = new Map(Object.entries({ Slot: 1, ...vars }));
	const tokenMap = new Map(Object.entries(tokens));
	const statWrites = [];
	const svc = {
		// the real binding (GUIScript.cpp:1379–1395), so the fake area must have the real `appendText`
		TextArea_Append: (ta, text, flags) => PY_BINDINGS.TextArea_Append(svc, ta, text, flags),
		Control_SetText: (ctrl, text) => PY_BINDINGS.Control_SetText(svc, ctrl, text),
		calls,
		statWrites,
		varMap,
		tokenMap,
		pc,
		game: { findPC: (slot) => (Number(slot) === 1 ? pc : null) },
		hasFeature: () => false,
		displaymsg: { displayConstantString: () => {} },
		getVar: (name) => varMap.get(name) ?? null,
		setVar: (name, v) => {
			varMap.set(name, v);
			calls.push(["setVar", name, v]);
		},
		getToken: (name) => tokenMap.get(name) ?? null,
		setToken: (name, v) => {
			tokenMap.set(name, String(v));
			calls.push(["setToken", name, String(v)]);
		},
		getString: (ref) => svc.strings.get(ref) ?? `str${ref}`,
		strings: new Map(),
		loadTable: (name) => svc.tables?.[name] ?? null,
		tables: {},
		loadWindow: (id, pack) => {
			calls.push(["loadWindow", id, pack]);
			return win;
		},
		setNextScript: (name) => calls.push(["setNextScript", name]),
		createString: (ref, text) => {
			calls.push(["createString", ref, text]);
			return 62015 + ref - 62015;
		},
		roll: (dice, size, add) => {
			calls.push(["roll", dice, size, add]);
			return 7;
		},
		getPlayerStat: (who, stat, base = 0) => {
			calls.push(["getPlayerStat", who, stat, base]);
			return (base ? (who?.Base?.[stat] ?? 0) : (who?.getStat?.(stat) ?? 0)) + 0;
		},
		setPlayerStat: (who, stat, value, pcf = true) => {
			calls.push(["setPlayerStat", who, stat, value, pcf]);
			statWrites.push([stat, value]);
			return 1;
		},
		createItem: () => {},
	};
	svc.tables = {};
	// the upstream-named bindings the scripts call (`GemRB.X`)
	installPythonBindings(svc);
	// The stat bindings are re-spied *after* the id law was installed: they still resolve
	// the global id through actorOf (so a slot/actor mix-up fails here too), and they also
	// record the write, which is what the sequence tests assert on. The unspied bindings
	// are exercised by the "resolve a slot before reading" test below.
	svc.GetPlayerStat = (globalID, stat, base = 0) => {
		const who = actorOf(svc, globalID);
		calls.push(["GetPlayerStat", globalID, who, stat, base]);
		return ((base ? who?.getBase?.(stat) : who?.getStat?.(stat)) ?? 0) + 0;
	};
	svc.SetPlayerStat = (globalID, stat, value, pcf = true) => {
		const who = actorOf(svc, globalID);
		calls.push(["SetPlayerStat", globalID, who, stat, value, pcf]);
		statWrites.push([stat, value]);
		return 1;
	};
	// The three engine-heavy bindings are spied: their engine path (inventory slots,
	// portraits, quick-slot pairing) is pinned by its own suites, while CharGen9's call law
	// — which id, which resref, which slot — is what this file pins. The id law itself is
	// covered by the GetPlayerStat/SetPlayerStat test above, which goes through the real
	// bindings.
	svc.FillPlayerInfo = (globalID, large, small, clear) =>
		calls.push(["FillPlayerInfo", globalID, large, small, clear]);
	svc.CreateItem = (globalID, ref, row, count) =>
		calls.push(["CreateItem", globalID, ref, row, count]);
	svc.SetEquippedQuickSlot = (globalID, slot) =>
		calls.push(["SetEquippedQuickSlot", globalID, slot]);
	// GemRB.Roll (GUIScript.cpp:4590) is a RAND dice roll; the gold assertion needs a fixed
	// die, and the roll semantics have their own suite.
	svc.Roll = (dice, size, add) => {
		calls.push(["Roll", dice, size, add]);
		return 7;
	};
	return svc;
}

/* -------------------------------------------------------------------- tests */

test("r1977 iwd2's CharGen9 is the finalising page, bg2's is only the overview", () => {
	const iwd2 = resolveGuiScriptModule("iwd2", "CharGen9");
	const bg2 = resolveGuiScriptModule("bg2", "CharGen9");
	assert.equal(typeof iwd2.nextPress, "function");
	assert.equal(typeof iwd2.setRaceBonuses, "function", "iwd2 owns the whole finalisation");
	assert.equal(iwd2.saveBio, CharGen9.saveBio);
	assert.equal(bg2.setRaceBonuses, undefined, "bg2/CharGen9.py only shows the overview");
});

test("r1977 actorOf accepts a live actor, a slot and a global id (GUIScript.cpp:1178–1198)", () => {
	const pc = actor();
	const gs = {
		game: {
			findPC: (s) => (s === 1 ? pc : null),
			getActorByGlobalID: (id) => (id === 3000 ? pc : null),
		},
	};
	assert.equal(actorOf(gs, pc), pc, "a live actor passes through");
	assert.equal(actorOf(gs, 1), pc, "a party slot resolves through FindPC");
	assert.equal(actorOf(gs, 3000), pc, "an id above 1000 is a global actor id");
	assert.equal(actorOf(gs, 9), null);
});

test("r1977 the GemRB stat bindings resolve a slot before reading (rule against silent zeros)", () => {
	const pc = actor({ stats: { [IE.IE_SEX]: 1 } });
	// the real bindings, no spies: this is the law itself
	const svc = { game: { findPC: (slot) => (slot === 1 ? pc : null) }, hasFeature: () => false };
	svc.getPlayerStat = (who, stat, base = 0) => (base ? who.getBase(stat) : who.getStat(stat));
	svc.setPlayerStat = (who, stat, value) => {
		if (!(who instanceof Object) || typeof who.getStat !== "function") return 0;
		who.setBaseNoPCF(stat, value);
		return 1;
	};
	installPythonBindings(svc);
	assert.equal(svc.GetPlayerStat(1, IE.IE_SEX), 1, "the slot is resolved, not read as NaN");
	assert.equal(
		svc.GetPlayerStat(7, IE.IE_SEX),
		null,
		"an empty slot is a logged refusal (:1180–1200)",
	);
	svc.SetPlayerStat(1, IE.IE_SEX, 0, 0);
	assert.equal(pc.Base[IE.IE_SEX], 0, "the write landed on the slot's actor");
	assert.equal(svc.SetPlayerStat(7, IE.IE_SEX, 0), null, "an empty slot writes nothing");
});

test("r1977 setRaceBonuses ORs the raceflag flag and adds its AC (CharGen9.py:44–56)", () => {
	const svc = spySvc();
	svc.tables.raceflag = table({ HUMAN: { FLAG: 0x0400, AC: 2 } });
	const before = svc.calls.length;
	CharGen9.setRaceBonuses(svc, 1, "HUMAN");
	const stateWrite = svc.calls
		.slice(before)
		.find((c) => c[0] === "SetPlayerStat" && c[3] === IE.IE_STATE_ID);
	assert.equal(stateWrite[4], 0x0400, ":50 — orig | FLAG");
	const acWrite = svc.calls
		.slice(before)
		.find((c) => c[0] === "SetPlayerStat" && c[3] === IE.IE_ARMORCLASS);
	assert.equal(acWrite[4], 2, ":54 — orig AC + the racial AC");
});

test("r1977 setRaceAbilities learns the racespab row's innate spells, and '*' means none", () => {
	const pc = actor();
	const svc = spySvc({ pc });
	svc.tables.racespab = table({ HUMAN: { SPECIAL_ABILITIES_FILE: "HUMANAB" } });
	svc.tables.HUMANAB = table({ 0: { 0: "SPIN101", 1: 1 }, 1: { 0: "SPIN102", 1: 2 } });
	CharGen9.setRaceAbilities(svc, 1, "HUMAN");
	assert.deepEqual(
		pc.record.filter((c) => c[0] === "learnSpell").map((c) => c[1]),
		["SPIN101", "SPIN102"],
		"both rows of the ability table (:38–41)",
	);

	const noAbilities = spySvc({ pc: actor() });
	noAbilities.tables.racespab = table({ ELF: { SPECIAL_ABILITIES_FILE: "*" } });
	CharGen9.setRaceAbilities(noAbilities, 1, "ELF");
	assert.equal(
		noAbilities.calls.some((c) => c[0] === "loadWindow"),
		false,
		"no table is loaded for a '*' race (:33–34)",
	);
});

test("r1977 saveBio keeps the stock strref and mints 62015 + slot otherwise (CharGen9.py:124–131)", () => {
	const bios = table({ FIGHTER: { BIO: 4242 } });
	const svc = spySvc({ pc: actor({ classId: 2 }) });
	svc.tables.bios = bios;
	installTables({ classes: table({ FIGHTER: { CLASSID: 2, CLASS: 1 } }) });
	svc.GetString = (ref) => (ref === 4242 ? "stock bio" : `str${ref}`);
	svc.getString = svc.GetString;

	CharGen9.revertPress(svc);
	assert.equal(CharGen9.getBioStrRef(), 4242, ":72 — the row's BIO column");
	assert.equal(svc.tokenMap.get("BIO"), "stock bio", ":73");

	svc.setToken("BIO", "stock bio");
	svc.calls.length = 0;
	CharGen9.saveBio(svc);
	assert.equal(
		svc.calls.some((c) => c[0] === "createString"),
		false,
		":128–129 unchanged",
	);

	svc.setToken("BIO", "my own words");
	svc.calls.length = 0;
	CharGen9.saveBio(svc);
	assert.deepEqual(
		svc.calls.find((c) => c[0] === "createString"),
		["createString", 62016, "my own words"],
	);
	const bioActor = svc.pc;
	assert.equal(bioActor.StrRefs[63], 62016, ":132 — the IWD2 bio slot is 63, not Verbal.Bio");
});

test("r1977 bioPress builds GUICG 51: four buttons, one deleted control, modally (CharGen9.py:90–122)", () => {
	const controls = new Map();
	const modalCalls = [];
	for (const id of [1, 2, 3, 4, 5, 6]) {
		controls.set(id, {
			id,
			text: null,
			actions: new Map(),
			focused: false,
			setText(t) {
				this.text = t;
			},
			setAction(k, fn) {
				this.actions.set(k, fn);
			},
			setFocus() {
				this.focused = true;
			},
			queryText: () => "edited",
		});
	}
	const win = {
		closed: false,
		removed: [],
		getControl: (id) => controls.get(id) ?? null,
		close() {
			this.closed = true;
		},
		displayModal(shadow) {
			modalCalls.push(shadow);
		},
	};
	for (const c of controls.values()) c.removeFromSuperview = () => {};
	const svc = spySvc({ win, tokens: { BIO: "start" } });
	CharGen9.bioPress(svc);

	assert.deepEqual(
		svc.calls.find((c) => c[0] === "loadWindow"),
		["loadWindow", 51, "GUICG"],
		":95",
	);
	assert.equal(controls.get(5).text, "str2240", ":98 Revert");
	assert.equal(controls.get(6).text, "str18622", ":102 Clear");
	assert.equal(controls.get(1).text, "str11962", ":106 Done");
	assert.equal(
		controls.get(2).text,
		"str13727",
		"Cancel, where :110 writes Start Over (BIOPAGE-1)",
	);
	assert.equal(typeof controls.get(1).actions.get(ControlAction.Click), "function");
	assert.deepEqual(modalCalls, [ModalShadow.Gray], ":121 ShowModal(MODAL_SHADOW_GRAY)");
	assert.equal(controls.get(4).focused, true, ":122 Focus()");
	assert.equal(controls.get(4).text, "start", ":116–120 the token seeds the editor");
	assert.equal(CharGen9.getBioWindow(), win);
	assert.equal(CharGen9.getEditControl(), controls.get(4));

	// Done keeps the edit (:84–88)
	controls.get(1).actions.get(ControlAction.Click)();
	assert.equal(svc.tokenMap.get("BIO"), "edited", ":86 QueryText");
	assert.equal(win.closed, true, ":87 BioWindow.Close() really closes the modal");
	// …and Cancel throws it away (:78–82)
	win.closed = false;
	svc.setToken("BIO", "start");
	CharGen9.bioPress(svc);
	// SaveBio's BioData is a local (:124, no `global`): it must not clobber the
	// copy Cancel restores from.
	svc.setToken("BIO", "typed");
	CharGen9.saveBio(svc);
	controls.get(2).actions.get(ControlAction.Click)();
	assert.equal(svc.tokenMap.get("BIO"), "start", ":79 the token is restored");
	assert.equal(win.closed, true, ":81 Cancel closes the modal too");
});

test("r1977 bioPress with an empty token reverts to the class bio (CharGen9.py:117–118)", () => {
	const win = {
		getControl: () => ({ setText() {}, setAction() {}, focus() {}, removeFromSuperview() {} }),
		displayModal() {},
	};
	const svc = spySvc({ win, tokens: { BIO: "" }, pc: actor() });
	svc.tables.bios = table({ FIGHTER: { BIO: 4242 } });
	installTables({ classes: table({ FIGHTER: { CLASSID: 2, CLASS: 1 } }) });
	svc.GetString = (ref) => (ref === 4242 ? "stock bio" : `str${ref}`);
	svc.getString = svc.GetString;
	CharGen9.bioPress(svc);
	assert.equal(svc.tokenMap.get("BIO"), "stock bio", "the default bio is restored");
});

test("r1977 onLoad shows step 9 and unpresses Next (CharGen9.py:21–28)", () => {
	const controls = new Map();
	for (const id of [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 11, 12, 13, 15, 16]) {
		controls.set(id, {
			id,
			text: null,
			state: ButtonState.PRESSED,
			setText(t) {
				this.text = t;
			},
			setState(s) {
				this.state = s;
			},
			setAction() {},
			// MakeDefault/MakeEscape from the real Button (GUIClasses.py:346–350)
			makeDefault: Button.prototype.makeDefault,
			makeEscape: Button.prototype.makeEscape,
			setHotKey() {},
			setFlags() {},
			appendText() {},
			setPicture() {},
			Frame: () => ({ x: 0, y: 0, w: 10, h: 10 }),
		});
	}
	const win = {
		getControl: (id) => controls.get(id) ?? null,
		focus() {},
		setEventProxy() {},
		Frame: () => ({ x: 0, y: 0, w: 640, h: 480 }),
	};
	const svc = spySvc({ win, pc: actor() });
	svc.tables.bios = table({ FIGHTER: { BIO: 11 } });
	installTables({ classes: table({ FIGHTER: { CLASSID: 2, CLASS: 1 } }) });
	CharGen9.onLoad(svc);
	assert.equal(getPersistButtons().get("Next")?.state, ButtonState.UNPRESSED, ":25");
	assert.equal(typeof svc.tokenMap.get("BIO"), "string", ":27 RevertPress ran");
});

test("r1977 NextPress finalises the character in upstream's order (CharGen9.py:134–231)", () => {
	const pc = actor({ feats: [Feat.Toughness] });
	const svc = spySvc({
		pc,
		vars: { BaseClass: 5, Class: 5, Alignment: 3, Slot: 1 },
		tokens: { CHARNAME: "Hero", LargePortrait: "LP", SmallPortrait: "SP", BIO: "bio text" },
	});
	installTables({
		classes: table({ FIGHTER: { CLASSID: 2, CLASS: 1 }, CAVALIER: { CLASSID: 5, CLASS: 5 } }),
		racetext: table({ HUMAN: { ID: 1, UPPERCASE: 10501 } }),
	});
	svc.tables = {
		clssrsmd: table({ FIGHTER: {}, CAVALIER: {} }),
		racersmd: table({ HUMAN: {} }),
		raceflag: table({ HUMAN: { FLAG: 1, AC: 1 } }),
		racespab: table({ HUMAN: { SPECIAL_ABILITIES_FILE: "*" } }),
		SAVE2DA: table({ 0: { 0: 1, 1: 1, 2: 1 } }),
		savefighter: table({ 0: { 0: 1, 1: 1, 2: 1 } }),
		repstart: table({ 2: { 0: 5 } }),
		strtgold: table({ 5: { 0: 6, 1: 3, 2: 2, 3: 10, 4: 4 } }),
		strtxp: table({ HUMAN: { VALUE: 5000 } }),
	};
	CharGen9.nextPress(svc);

	const written = (stat) => svc.statWrites.filter(([s]) => s === stat);
	assert.deepEqual(
		written(IE.IE_MAXHITPOINTS).at(-1),
		[IE.IE_MAXHITPOINTS, 3],
		":170 toughness × 3",
	);
	assert.deepEqual(written(IE.IE_HITPOINTS).at(-1), [IE.IE_HITPOINTS, 3], ":171");
	assert.deepEqual(written(IE.IE_REPUTATION).at(-1), [IE.IE_REPUTATION, 50], ":183 repstart x 10");
	// :200 — Roll(3, 6, 2) = 7 (the spy) → 7 * 10 + rate(4 * (levels-1)); levels is 0 here so 0
	assert.deepEqual(written(IE.IE_GOLD).at(-1), [IE.IE_GOLD, 70]);
	assert.deepEqual(
		svc.calls.find((c) => c[0] === "Roll"),
		["Roll", 3, 6, 2],
		":200 dice, size, add",
	);
	assert.deepEqual(written(IE.IE_EA).at(-1), [IE.IE_EA, 2], ":202");
	assert.deepEqual(written(IE.IE_HATEDRACE).at(-1), [IE.IE_HATEDRACE, 0], ":201 unset → 0");
	assert.deepEqual(written(IE.IE_XP).at(-1), [IE.IE_XP, 5000], ":225 strtxp by race");
	assert.deepEqual(
		svc.calls.find((c) => c[0] === "setNextScript"),
		["setNextScript", "SPPartyFormation"],
	);
	assert.deepEqual(
		svc.calls.find((c) => c[0] === "setVar"),
		["setVar", "ImportedChar", 0],
	);
	assert.deepEqual(
		pc.record.find((c) => c[0] === "setName"),
		["setName", "Hero", 0],
		':203 — SetPlayerName(MyChar, GetToken("CHARNAME"), 0)',
	);
	// the class level is cleared then re-derived (:219–221)
	const levels = svc.statWrites.filter(([s]) => s === IE.IE_LEVELFIGHTER);
	assert.deepEqual(levels, [
		[IE.IE_LEVELFIGHTER, 0],
		[IE.IE_LEVELFIGHTER, 1],
	]);
	assert.equal(
		pc.record.some((c) => c[0] === "chargeAllSpells"),
		true,
		":231 ChargeSpells",
	);
});

test("r1977 the imported-character branch is short and skips creation (CharGen9.py:138–147)", () => {
	const pc = actor();
	const svc = spySvc({ pc, vars: { ImportedChar: 1 }, tokens: { CHARNAME: "Imp" } });
	CharGen9.nextPress(svc);
	assert.deepEqual(
		svc.calls.find((c) => c[0] === "setNextScript"),
		["setNextScript", "SPPartyFormation"],
	);
	assert.equal(svc.statWrites.length, 0, "no stat is written for an imported character");
	assert.equal(
		pc.record.some((c) => c[0] === "chargeAllSpells"),
		true,
	);
});
