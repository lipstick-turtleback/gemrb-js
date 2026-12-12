// r1624 wave-5 audit pins — fixes verified against the GemRB oracle this round
// (consolidated report: docs/engine/archive/audits/audit-wave5-report.md, raw: grb-tmp/audit-*.md):
//  - WorldMap D1: getEncounterLink uses the non-const flexible GetArea pass
//    (WorldMap.cpp:361–366) — FLEXIBLE_WMAP rounded names resolve there.
//  - WorldMap D2: DistanceScale*4 BFS accumulation wraps mod 2^32 (WorldMap.cpp:296–297)
//    and WorldMapControl truncates the wrapped product (GUIScript.cpp:2905/2920).
//  - Scriptable F1: AuraPolluted emits the AuraCleansed feedback message when
//    IE_AURACLEANSING clears the cooldown (Scriptable.cpp:1634–1637).
//  - GAM bestiary (SL-2): importSavedGame loads gam.beasts into Game.beasts
//    (GAMImporter.cpp:281–288).
//  - boot soundDurationMs (A1): truncating GetLengthMs law with the /channels step
//    for ACM sources (SoundMgr.h:27–28) and the WAV samples law (WAVReader.cpp:172–176).
//  - LUSpellSelection G3: chargen memo mode (BG1/IWD2 wizard) toggles MemoBook via
//    MemorizePress (LUSpellSelection.py:386–420) and Done memorizes the picks first
//    (SpellsDonePress :253–258).
// SPDX-License-Identifier: GPL-2.0-or-later

import assert from "node:assert/strict";
import test from "node:test";

import { soundDurationMs } from "../src/boot.js";
import { WindowScriptingRef } from "../src/core/GUI/GUIScriptInterface.js";
import { ACT } from "../src/core/Scriptable/PCStatStruct.js";
import { ScriptEngine } from "../src/core/ScriptEngine.js";
import { openSpellsWindow } from "../src/GUIScripts/LUSpellSelection.js";
import {
	Actor,
	CREKnownSpell,
	FT,
	Game,
	GFFlags,
	GUIColors,
	HCStrings,
	IE,
	Point,
	Scriptable,
	ScriptableType,
	WMP_ENTRY,
	WMPAreaEntry,
	WMPAreaLink,
	WMPDirection,
	WorldMap,
} from "../src/index.js";
import { importSavedGame } from "../src/plugins/GAMImporter/GAMImporter.js";
import { setupQuickSlot } from "../src/plugins/GUIScript/GUIScript.js";

// --- WorldMap D1/D2 -------------------------------------------------------------

// Linear map: AR0100 -east-> AR0200 (scale 2)
function buildMap(services = {}) {
	const wm = new WorldMap(services);
	const mk = (name, x) => {
		const ae = new WMPAreaEntry();
		ae.AreaName = name;
		ae.AreaResRef = name;
		ae.pos = new Point(x, 0);
		ae.AreaStatus = WMP_ENTRY.VISIBLE | WMP_ENTRY.ACCESSIBLE | WMP_ENTRY.WALKABLE;
		return ae;
	};
	wm.addAreaEntry(mk("AR0100", 0));
	wm.addAreaEntry(mk("AR0200", 100));
	const link = (areaIndex, scale) =>
		Object.assign(new WMPAreaLink(), { AreaIndex: areaIndex, DistanceScale: scale });
	wm.addAreaLink(link(1, 2));
	wm.addAreaLink(link(0, 2));
	wm.area_entries[0].AreaLinksIndex[WMPDirection.EAST] = 0;
	wm.area_entries[0].AreaLinksCount[WMPDirection.EAST] = 1;
	wm.area_entries[1].AreaLinksIndex[WMPDirection.WEST] = 1;
	wm.area_entries[1].AreaLinksCount[WMPDirection.WEST] = 1;
	return wm;
}

test("r1624 WorldMap D1: getEncounterLink resolves FLEXIBLE_WMAP rounded names (WorldMap.cpp:361–366)", () => {
	const flexSvc = { hasFeature: (f) => f === GFFlags.FLEXIBLE_WMAP, rand: () => 99 };
	const wm = buildMap(flexSvc);
	wm.calculateDistances("AR0100", WMPDirection.EAST);
	// "AR0250" is not an entry; the flexible pass rounds to AR0200 (250-200 < 100)
	const res = wm.getEncounterLink("AR0250");
	assert.ok(res.link, "flexible lookup found the rounded area's link");
	assert.equal(res.encounter, false, "rand 99 never beats EncounterChance");

	const strictSvc = { hasFeature: () => false, rand: () => 99 };
	const wm2 = buildMap(strictSvc);
	wm2.calculateDistances("AR0100", WMPDirection.EAST);
	const res2 = wm2.getEncounterLink("AR0250");
	assert.equal(res2.link, null, "without FLEXIBLE_WMAP the rounded name is unknown");
});

test("r1624 WorldMap D2: DistanceScale*4 accumulates with unsigned wrap (WorldMap.cpp:296–297)", () => {
	// 2^30 * 4 = 2^32 -> wraps to 0 as C++ unsigned int
	const wm = buildMap({ hasFeature: () => false, rand: () => 99 });
	wm.area_links[0].DistanceScale = 2 ** 30;
	wm.calculateDistances("AR0100", WMPDirection.EAST);
	assert.equal(wm.getDistance("AR0200"), 0, "(2^30 * 4) >>> 0 === 0");
});

// --- Scriptable F1 --------------------------------------------------------------

// Scriptable.getStat is abstract on the base class (Actor.cpp owns the stat store);
// the pin needs the minimal concrete subclass, as in scriptable.test.js.
class TestActor extends Scriptable {
	constructor(stats) {
		super(ScriptableType.ST_ACTOR);
		this.stats = stats;
	}
	getStat(id) {
		return this.stats[id] ?? 0;
	}
}

test("r1624 Scriptable F1: AuraPolluted emits AuraCleansed feedback (Scriptable.cpp:1634–1637)", () => {
	const s = new TestActor({ [IE.IE_AURACLEANSING]: 1 });
	s.AuraCooldown = 5;
	const calls = [];
	s.services = {
		hasFeedback: (t) => t === FT.STATES,
		displaymsg: {
			displayConstantStringName: (strref, color, actor) => calls.push([strref, color, actor]),
		},
	};
	assert.equal(s.auraPolluted(), false, "cleansing pollutes nothing");
	assert.equal(s.AuraCooldown, 0);
	assert.deepEqual(calls, [[HCStrings.AuraCleansed, GUIColors.WHITE, s]]);

	// without the cleansing stat the aura pollutes and no message is sent
	const s2 = new TestActor({});
	s2.AuraCooldown = 5;
	s2.services = {
		hasFeedback: () => true,
		displaymsg: {
			displayConstantStringName: () => calls.push(["x"]),
		},
	};
	assert.equal(s2.auraPolluted(), true);
	assert.equal(calls.length, 1, "no extra feedback on the polluted path");
});

// --- GAM bestiary (SL-2) --------------------------------------------------------

test("r1624 GAM SL-2: importSavedGame loads the bestiary into Game.beasts (GAMImporter.cpp:281–288)", () => {
	const game = new Game();
	const beasts = Array.from({ length: 260 }, (_, i) => (i * 7) & 0xff);
	importSavedGame(
		game,
		{
			party: [],
			npcs: [],
			gameTimeSeconds: 0,
			whichFormation: 0,
			formations: [],
			partyGold: 0,
			npcAreaViewed: -1,
			weatherBits: 0,
			worldMapArea: "",
			currentLink: -1,
			reputation: 100,
			controlStatus: 0,
			expansion: 0,
			realTime: 0,
			globals: new Map(),
			kaputz: new Map(),
			journal: [],
			familiar: { resRefs: new Map() },
			beasts,
			savedLocations: [],
			planeLocations: [],
		},
		[],
		[],
		"AR0100",
	);
	assert.deepEqual(game.beasts, beasts);
});

// --- boot soundDurationMs (A1) --------------------------------------------------

function acmBytes(sampleCount, channels, sampleRate) {
	const b = new Uint8Array(28 + 4 + 4 + 2 + 2);
	b.set([0x57, 0x41, 0x56, 0x43], 0); // "WAVC"
	const dv = new DataView(b.buffer);
	dv.setUint32(28, 0x01032897, true); // ACM marker
	dv.setUint32(32, sampleCount, true);
	dv.setUint16(36, channels, true);
	dv.setUint16(38, sampleRate, true);
	return b;
}

function wavBytes({ channels, rate, bits, dataSize }) {
	const b = new Uint8Array(44);
	const dv = new DataView(b.buffer);
	b.set([0x52, 0x49, 0x46, 0x46], 0); // "RIFF"
	b.set([0x57, 0x41, 0x56, 0x45], 8); // "WAVE"
	b.set([0x66, 0x6d, 0x74, 0x20], 12); // "fmt "
	dv.setUint32(16, 16, true);
	dv.setUint16(20, 1, true);
	dv.setUint16(22, channels, true);
	dv.setUint32(24, rate, true);
	dv.setUint32(28, (rate * channels * bits) / 8, true);
	dv.setUint16(32, (channels * bits) / 8, true);
	dv.setUint16(34, bits, true);
	b.set([0x64, 0x61, 0x74, 0x61], 36); // "data"
	dv.setUint32(40, dataSize, true);
	return b;
}

test("r1624 A1: ACM length truncates at each step and divides by channels (SoundMgr.h:29–35)", () => {
	// trunc(trunc(1001/2) * 1000 / 22050) = trunc(500 * 1000 / 22050) = trunc(22.67) = 22
	// (Math.round would give 23; without /channels it would be 45)
	assert.equal(soundDurationMs(acmBytes(1001, 2, 22050)), 22);
	assert.equal(soundDurationMs(acmBytes(44100, 1, 22050)), 2000);
	assert.equal(soundDurationMs(acmBytes(100, 0, 22050)), 0, "zero channels -> 0");
});

test("r1624 A1: WAV length uses the samples law + trunc (WAVReader.cpp:172–176)", () => {
	// 8-bit mono 8000 Hz, 44101 data bytes: trunc(44101 * 1000 / 8000) = trunc(5512.625) = 5512
	assert.equal(
		soundDurationMs(wavBytes({ channels: 1, rate: 8000, bits: 8, dataSize: 44101 })),
		5512,
	);
	// 16-bit: samples = dataSize >> 1
	assert.equal(
		soundDurationMs(wavBytes({ channels: 2, rate: 44100, bits: 16, dataSize: 176400 })),
		1000,
	);
});

// --- LUSpellSelection G3 memo mode ----------------------------------------------

function memoScene() {
	const log = { memorized: [], learned: [], closed: false, nextScript: null };
	const controls = new Map();
	const control = (id) => {
		const c = {
			controlId: id,
			disabled: null,
			handler: null,
			setText() {
				return c;
			},
			setDisabled(v) {
				c.disabled = Boolean(v);
				return c;
			},
			setAction(_a, fn) {
				if (typeof fn === "function") c.handler = fn;
				return c;
			},
			setState() {
				return c;
			},
			setFlags() {
				return c;
			},
			setTooltip() {
				return c;
			},
			setBorder() {
				return c;
			},
			setImage() {
				return c;
			},
			setPicture() {
				return c;
			},
			setVisible() {
				return c;
			},
			setValueRange() {
				return c;
			},
			setValue() {
				return c;
			},
			getValue() {
				return 0;
			},
			setFrame() {
				return c;
			},
			setHotKey() {
				return c;
			},
		};
		controls.set(id, c);
		return c;
	};
	const window = {
		frame: { x: 0, y: 0, w: 300, h: 300 },
		getControl: (id) => control(id),
		addSubview() {},
		setFrameOrigin() {},
		close() {
			log.closed = true;
		},
		focus() {},
		displayModal() {},
	};
	// the chargen main window, resolved via the scripting-ref group "GUICG"
	const main = { frame: { x: 0, y: 0, w: 800, h: 600 } };
	ScriptEngine.registerScriptingRef(new WindowScriptingRef(main, 0, "GUICG"));

	const spellData = {
		SPWI101: {
			SpellResRef: "SPWI101",
			PrimaryType: 5,
			ExclusionSchool: 0,
			SpellLevel: 1,
			SpellName: 1001,
			SpellDesc: 2001,
			Type: 1,
			Level: 0,
		},
		SPWI102: {
			SpellResRef: "SPWI102",
			PrimaryType: 0,
			ExclusionSchool: 0,
			SpellLevel: 1,
			SpellName: 1002,
			SpellDesc: 2002,
			Type: 1,
			Level: 0,
		},
		SPWI201: {
			SpellResRef: "SPWI201",
			PrimaryType: 5,
			ExclusionSchool: 0,
			SpellLevel: 2,
			SpellName: 1001,
			SpellDesc: 2001,
			Type: 1,
			Level: 1,
		},
		SPWI202: {
			SpellResRef: "SPWI202",
			PrimaryType: 0,
			ExclusionSchool: 0,
			SpellLevel: 2,
			SpellName: 1002,
			SpellDesc: 2002,
			Type: 1,
			Level: 1,
		},
	};
	const table = (rows) => ({
		queryFieldSigned: (row, col) => rows?.[String(row)]?.[String(col)] ?? 0,
		queryField: (row, col) => String(rows?.[String(row)]?.[String(col)] ?? ""),
		getRowCount: () => Object.keys(rows ?? {}).length,
	});
	const svc = {
		gameType: "bg1",
		setVar() {},
		gameData: {
			loadTable: (name) => {
				const ref = String(name).toUpperCase();
				if (ref === "MXSPLWIZ") return table({ 2: { 1: 3 } }); // slot gate at char level 2
				// learning rows are char levels, cols are spell levels: one pick per spell level
				if (ref === "SPLWIZKN")
					// row = character level, col = spell level: one new pick at each spell level
					return table({ 1: { 1: 0 }, 2: { 1: 1, 2: 1 } });
				// two level-1 spells (the memorisation page re-lists these, :331–336)
				if (ref === "SPELLS") return table({ MAGE: { 1: 2, 2: 2 } });
				return null;
			},
			getSpell: (ref) => spellData[String(ref).toUpperCase()] ?? null,
			getFactoryResource: () => ({ cycles: [{ FramesCount: 1 }], getFrame: () => null }),
		},
		getString: (ref) => `#${ref}`,
		getTokenDictionary: () => new Map(),
		loadWindow: () => window,
		setNextScript: (name) => (log.nextScript = name),
	};
	const pc = new Actor({ gameData: svc.gameData });
	// SPWI201 is already in the book at wizard level 2 (known index 0)
	pc.spellbook.addKnownSpell(new CREKnownSpell("SPWI201", 1, 1), 0);
	const origMemorize = pc.spellbook.memorizeSpell.bind(pc.spellbook);
	pc.spellbook.memorizeSpell = (spl, usable) => {
		log.memorized.push([spl.SpellResRef, usable]);
		return origMemorize(spl, usable);
	};
	pc.learnSpell = (ref) => {
		log.learned.push(ref);
		pc.spellbook.addKnownSpell(new CREKnownSpell(ref, String(ref).startsWith("SPWI1") ? 0 : 1, 1));
		return 0;
	};
	return { log, controls, pc, svc };
}

test("r1624 G3: chargen learns, then the memorisation page toggles MemoBook picks (LUSpellSelection.py:253–258,288–305,386–420)", () => {
	const { log, controls, pc, svc } = memoScene();
	const win = openSpellsWindow(pc, "MXSPLWIZ", 2, 1, 0, svc, { chargen: true });
	assert.ok(win, "window opened");
	const done = controls.get(0); // chargen Done is control 0
	// Learn page 1: SPWI101 (the known SPWI201 is filtered out of the level-2 page later).
	controls.get(2).handler();
	assert.equal(done.disabled, false, "last point spent enables Done");
	done.handler(); // :270–286 → next level with picks
	assert.deepEqual(log.learned, ["SPWI101"]);
	// Learn page 2: only SPWI202 is new (SPWI201 is known, :186–192).
	controls.get(2).handler();
	done.handler(); // :288–305 → the memorisation pass, now that every pick is spent
	assert.deepEqual(log.learned, ["SPWI101", "SPWI202"]);
	// The memorisation page re-lists level 1 (:331–336); SPWI101 is known, so MemoBook = 1.
	controls.get(2).handler();
	assert.equal(done.disabled, false, "the memorisation pick enables Done");
	controls.get(2).handler(); // toggle it back off — MemorizePress refunds the point (:388–392)
	assert.equal(done.disabled, true, "unpicking re-disables Done");
	controls.get(2).handler(); // and pick it again
	done.handler(); // :253–258 — memorize the MemoBook picks first
	assert.deepEqual(log.memorized, [["SPWI101", true]], "MemorizeSpell(pc, type, level, 0, 1)");
});

// --- G2: GUIScript.SetupQuickSlot + ACT.CLEAR/RESTORE ---------------------------

test("r1624 G2: SetupQuickSlot assigns via Gemrb2IWD2Qslot, -1 reverts, range guarded (GUIScript.cpp:10850–10870)", () => {
	assert.equal(ACT.CLEAR, 34, "ie_action.py:41");
	assert.equal(ACT.RESTORE, 35, "ie_action.py:42");
	const calls = [];
	const actor = {
		PCStats: { QSlots: new Array(12).fill(0xff) },
		gemrb2IWD2Qslot: (act, slot) => {
			calls.push([act, slot]);
			return act + 1000;
		},
		initButtons: (cls, forced) => calls.push(["init", cls, forced]),
		getActiveClass: () => 7,
		getName: () => "tester",
		getGlobalID: () => 1,
	};
	assert.equal(setupQuickSlot({}, actor, 3, ACT.CAST), true);
	assert.equal(actor.PCStats.QSlots[3], ACT.CAST + 1000);
	assert.deepEqual(calls[0], [ACT.CAST, 3]);
	assert.equal(setupQuickSlot({}, actor, -1, 0), true, "-1 reverts to class defaults");
	assert.deepEqual(calls[1], ["init", 7, true]);
	assert.equal(setupQuickSlot({}, actor, 12, 0), false, "out-of-range slot refused + logged");
	assert.equal(setupQuickSlot({}, { PCStats: null }, 0, 0), false, "no PCStats refused + logged");
});
