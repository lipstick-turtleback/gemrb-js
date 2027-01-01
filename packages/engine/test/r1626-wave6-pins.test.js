// r1626 wave-6 audit pins — fixes verified against the GemRB oracle this round
// (consolidated report: docs/engine/archive/audits/audit-wave6-report.md, raw: grb-tmp/audit-w6-*.md):
//  - w6-gamescript2 W6-A1: givepartygoldglobal passes the ieDword gold to AddGold as a
//    SIGNED int (Game.cpp:1418) — gold | 0, same law as givepartygold (Actions.cpp:2867–2880).
//  - w6-core2 W6-1: badSpellProtEntry.stat is USHRT_MAX (GameData.h:43), not 0 — the
//    checkIWDTargeting STI.INVALID guard depends on it.
//  - w6-core2 W6-2: Explode(s,'*',1) drops a trailing empty token (String.h:121–157).
//  - w6-guiopt F1/F2/F5/F12 + w6-guimg G1 step 1: GUIOPT/GUIMOVIE/GUISAVE/MenuWindow/
//    GUICommon/GUIMG registered in GUI_SCRIPT_MODULES; GUIOPT.openQuitMsgWindow exported
//    (Interface.cpp:1103 RunFunction target).
//  - w6-saveload SL-3: AnotherArea follows CurrentArea only when the NPCAreaViewed PC
//    overrides it, never for PST (GAMImporter.cpp:179–182).
// SPDX-License-Identifier: GPL-2.0-or-later

import assert from "node:assert/strict";
import test from "node:test";
import { IE } from "@gemrb-js/formats/includes/ie_stats.js";
import { explodeStar, GameData } from "../src/core/GameData.js";
import { actionLinksBatch } from "../src/core/GameScript/ActionLinks.js";
import { GAMVersion } from "../src/core/versions.js";
import { Actor, Button, ControlAction, Game } from "../src/index.js";
import { importSavedGame } from "../src/plugins/GAMImporter/GAMImporter.js";
import { resolveGUIScriptFunction } from "../src/plugins/GUIScript/ScriptModules.js";

const handlers = Object.fromEntries(actionLinksBatch.map(([name, fn]) => [name, fn]));

// --- W6-A1: GivePartyGoldGlobal signed wrap --------------------------------------

test("r1626 W6-A1: givepartygoldglobal wraps the ieDword to signed for AddGold (Game.cpp:1418)", () => {
	let added = null;
	const runtime = {
		variables: { checkVariable: () => -5 },
		matching: { game: { addGold: (g) => (added = g) } },
	};
	// no actor: the full (negative) variable reaches AddGold as a signed int
	handlers.givepartygoldglobal(
		{ Type: 6 },
		{ string0Parameter: "G", string1Parameter: "GLOBAL" },
		runtime,
	);
	assert.equal(added, -5, "ieDword 0xfffffffb passed as int -5, not 4294967291");

	// actor with 50 gold: caps at the actor's gold, then signed 50
	const set = [];
	const act = { Type: 0, getStat: () => 50, getBase: () => 50, setBase: (_s, v) => set.push(v) };
	const rt2 = {
		variables: { checkVariable: () => -10 },
		matching: { game: { addGold: (g) => (added = g) } },
	};
	handlers.givepartygoldglobal(act, { string0Parameter: "G", string1Parameter: "GLOBAL" }, rt2);
	assert.deepEqual(set, [0]);
	assert.equal(added, 50);
});

// --- W6-1: bad spell-prot entry --------------------------------------------------

test("r1626 W6-1: out-of-range splprot index returns the USHRT_MAX bad entry (GameData.h:43)", () => {
	const gd = new GameData({ loadTable: () => null });
	const bad = gd.getSpellProt(999);
	assert.equal(bad.stat, 0xffff, "value-initialized stat = USHRT_MAX, so STI.INVALID fires");
	assert.equal(bad.value, 0);
	assert.equal(gd.getSpellProt(-1).stat, 0xffff, "negative idx misses too (unsigned upstream)");
});

// --- W6-2: Explode trailing '*' --------------------------------------------------

test("r1626 W6-2: explodeStar drops the trailing empty token (String.h:121–157)", () => {
	assert.deepEqual(explodeStar("ABC"), ["ABC"]);
	assert.deepEqual(explodeStar("A*B"), ["A", "B"]);
	assert.deepEqual(explodeStar("ABC*"), ["ABC"], "trailing '*' → one element, no RAND(1,0)");
	assert.deepEqual(explodeStar("*"), [""], "lone '*' → [''], the last empty is popped");
});

// --- module registry (guiopt F1/F2/F5, guimg G1 step 1) --------------------------

test("r1626: GUIOPT/GUIMOVIE/GUISAVE/MenuWindow/GUIMG are registered and resolvable", () => {
	for (const [mod, fn] of [
		["GUIOPT", "OpenQuitMsgWindow"],
		["GUIOPT", "OpenOptionsWindow"],
		["GUIMOVIE", "PlayPress"],
		["GUISAVE", "OpenSaveWindow"],
		["MenuWindow", "RestPress"],
		["GUIMG", "OpenMageWindow"],
	]) {
		assert.equal(typeof resolveGUIScriptFunction(mod, fn), "function", `${mod}.${fn} resolvable`);
	}
});

// --- SL-3: AnotherArea law --------------------------------------------------------

function gamWith(over = {}) {
	return {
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
		beasts: null,
		savedLocations: [],
		planeLocations: [],
		...over,
	};
}

test("r1626 SL-3: AnotherArea follows CurrentArea only for the NPCAreaViewed PC, never PST (GAMImporter.cpp:179–182)", () => {
	const rec = {
		partyOrder: 0,
		creResRef: "C",
		pos: { x: 0, y: 0 },
		orientation: 0,
		talkCount: 0,
		modalState: 0,
		area: "AR0200",
		selected: 0,
	};
	// matching PC in party → override applies
	const g1 = new Game();
	importSavedGame(g1, gamWith({ party: [rec], npcAreaViewed: 0 }), [new Actor({})], [], "AR0200");
	assert.equal(g1.currentArea, "AR0200");
	assert.equal(g1.anotherArea, "AR0200", "viewed PC overrides → AnotherArea follows");

	// no matching PC → AnotherArea untouched
	const g2 = new Game();
	importSavedGame(g2, gamWith({ party: [], npcAreaViewed: 5 }), [], [], "AR0200");
	assert.equal(g2.anotherArea, undefined, "no NPCAreaViewed match → AnotherArea not clobbered");

	// PST: never, even with a match
	const g3 = new Game();
	importSavedGame(
		g3,
		gamWith({ gamVersion: GAMVersion.PST, party: [rec], npcAreaViewed: 0 }),
		[new Actor({})],
		[],
		"AR0200",
	);
	assert.equal(g3.currentArea, "AR0200");
	assert.equal(g3.anotherArea, undefined, "PST never sets AnotherArea here");
});

// --- IE import sanity (used above) ------------------------------------------------

test("r1626: IE.IE_GOLD import present (pin hygiene)", () => {
	assert.equal(typeof IE.IE_GOLD, "number");
});

// --- guiopt F3/F6/F7 --------------------------------------------------------------

import { setGamedaysAndHourToken } from "../src/GUIScripts/GUICommon.js";
import { openQuitMsgWindow } from "../src/GUIScripts/GUIOPT.js";
import { optCheckbox } from "../src/GUIScripts/GUIOPTControls.js";

test("r1626 F7: setGamedaysAndHourToken sets all seven date tokens from game seconds (GUICommon.py:115–131)", () => {
	// GemRB.GetGameTime is SECONDS (GUIScript.cpp:4793–4800: GameTime /
	// core->Time.defaultTicksPerSec), so the clock is ticks and the tokens are seconds
	// (W10-GUISC3-2, r1655).
	const tokens = new Map();
	const SECONDS = 2 * 7200 + 3 * 300 + 10;
	// the facade shape: GemRB.GetGameTime is SECONDS and GemRB.SetToken writes the dictionary
	const svc = (seconds) => ({
		GetGameTime: () => seconds,
		SetToken: (name, value) => tokens.set(name, String(value)),
		getString: (ref) => `#${ref}`,
	});
	setGamedaysAndHourToken(svc(SECONDS));
	assert.equal(tokens.get("GAMEDAY"), "2");
	assert.equal(tokens.get("GAMEDAYS"), "2");
	assert.equal(tokens.get("HOUR"), "3");
	assert.equal(tokens.get("DAY"), "2");
	assert.equal(tokens.get("MINUTE"), String(Math.trunc(SECONDS / 60) % 60));
	assert.equal(tokens.get("DURATION"), "#10697 #10699 #10700");
	assert.equal(tokens.get("DURATIONNOAND"), "#10697 #10700");
	// days == 0 → hours only
	tokens.clear();
	setGamedaysAndHourToken(svc(300));
	assert.equal(tokens.get("DURATION"), "#10701", "one hour, no days");
});

test("r1626 F3: quit-dialog Save disarms QuitAfterSave if GUISAVE cannot open", () => {
	const vars = new Map();
	const buttons = new Map();
	const mk = (id) => {
		if (buttons.has(id)) return buttons.get(id);
		const b = {
			id,
			handler: null,
			setText() {
				return b;
			},
			setState() {
				return b;
			},
			setAction(_a, fn) {
				if (typeof fn === "function") b.handler = fn;
				return b;
			},
			makeDefault() {},
			makeEscape() {},
		};
		buttons.set(id, b);
		return b;
	};
	const loaded = [];
	const quitAfterSave = [];
	const svc = {
		// GUIOPT:5 is the quit dialog; GUIOPT.py:463 then opens GUISAVE through the
		// engine's own module (r1658 W10-GUISB-7). No GUISAVE pack here → the open is
		// refused with a log, which is enough to prove the call happened.
		loadWindow: (id) => {
			loaded.push(id);
			if (id !== 5) return null;
			return { getControl: (ctl) => mk(ctl), setFlags() {}, displayModal() {}, close() {} };
		},
		gs: {
			setVar(n, v) {
				vars.set(n, v);
				if (n === "QuitAfterSave") quitAfterSave.push(v);
			},
		},
		getString: (r) => `#${r}`,
		getView: () => null,
	};
	openQuitMsgWindow(svc);
	buttons.get(0).handler(); // Save
	assert.equal(vars.get("AskAndExit"), 0, "dialog closed → AskAndExit reset");
	assert.deepEqual(quitAfterSave, [1, 0], "the missing window clears the freshly armed flag");
	assert.deepEqual(loaded, [5, 0], "SaveGamePress opens GUISAVE window 0 itself");
});

test("r1626 F6: the Full Screen checkbox fires onPress → setFullScreen (GUIOPT.py:176–178)", () => {
	const opts = new Map([["Full Screen", 0]]);
	let fullscreen = null;
	const controls = new Map();
	const mkBtn = (id) => {
		if (!controls.has(id)) controls.set(id, new Button());
		return controls.get(id);
	};
	const button = mkBtn(9);
	const svc = {
		gs: {
			gameData: {
				getFactoryResource: () => ({ cycles: [{ FramesCount: 1 }], getFrame: () => null }),
			},
		},
		getString: (r) => `#${r}`,
		getOption: (n) => opts.get(n) ?? 0,
		setOption: (n, v) => opts.set(n, v),
		setFullScreen: (on) => (fullscreen = on),
	};
	const win = { getControl: (id) => mkBtn(id ?? 0) };
	svc.helpControl = 40;
	optCheckbox(win, svc, {
		id: 9,
		label: 15,
		name: 17131,
		help: 18000,
		variable: "Full Screen",
		onPress: () => svc.setFullScreen?.(svc.getOption("Full Screen") & 1),
	});
	button.doToggle();
	button.performAction(ControlAction.Click);
	assert.equal(opts.get("Full Screen"), 1);
	assert.equal(fullscreen, 1, "SetFullScreen(GetVar) applied on toggle");
});
