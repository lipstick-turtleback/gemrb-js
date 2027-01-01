// SPDX-License-Identifier: GPL-2.0-or-later
// r2025 — PST's `Game.py`. Two functions only: `EnterGame` (party size, protagonist mode, then PST's
// own HUD) and `CheckKarachUpgrade`, Dak'kon's blade upgrade, which `Actions.cpp:3037–3084` runs through
// `RunFunction` with three arguments — the reason the port's `Game` dispatch may no longer drop them.

import assert from "node:assert/strict";
import test from "node:test";
import { Region } from "@gemrb-js/formats/core/Region.js";
import { IE } from "@gemrb-js/formats/includes/ie_stats.js";
import { ProtagonistMode } from "../src/core/Game.js";
import { Button } from "../src/core/GUI/Button.js";
import * as SharedGame from "../src/GUIScripts/Game.js";
import * as PstGame from "../src/GUIScripts/pst/Game.js";
import * as PstMessage from "../src/GUIScripts/pst/MessageWindow.js";
import {
	dispatchGuiScriptFunction,
	resolveGuiScriptModule,
} from "../src/plugins/GUIScript/ScriptModules.js";

/** A facade whose stat table is written per test; `pcs[slot]` is a `{stat: value}` map. */
function fakeSvc({ pcs = {}, partySize = 6, rolls = [], items = [], sounds = [] } = {}) {
	const queue = [...rolls];
	const game = {
		partySize: 0,
		protagonistMode: ProtagonistMode.Yes,
		setPartySize(size) {
			this.partySize = size;
		},
		setProtagonistMode(mode) {
			this.protagonistMode = mode;
		},
	};
	const loaded = [];
	const svc = {
		game,
		maxPartySize: partySize,
		items,
		sounds,
		// The bindings resolve the global ID Actions.cpp passes; the camelCase seams take an actor
		// and throw on a number, as the real ones do (CHU-53).
		GetPlayerStat: (pc, stat) => pcs[pc]?.[stat] ?? 0,
		CreateItem: (pc, ref, row) => items.push([pc, ref, row]),
		getPlayerStat: () => {
			throw new TypeError("getPlayerStat takes an actor, not an id");
		},
		createItem: () => {
			throw new TypeError("createItem takes an actor, not an id");
		},
		playSound: (ref) => sounds.push(ref),
		roll: (dice, sides, add) => {
			assert.deepEqual([dice, sides, add], [1, 2, 0], "GemRB.Roll(1, 2, 0)");
			return queue.length ? queue.shift() : 1;
		},
		// the HUD EnterGame hands off to
		getVar: () => 0,
		setVar: () => {},
		getGUIFlags: () => 0,
		gameGetPartyGold: () => 0,
		getString: (ref) => `str${ref}`,
		windowPack: () => "GUIW",
		loaded,
		loadWindow: (id) => {
			loaded.push(id);
			return null;
		},
		getView: () => null,
		gs: { game: {}, getGame: () => ({ findPC: () => null }), gameData: {} },
	};
	return svc;
}

test("pst/Game resolves to PST's module, not the shared one", () => {
	assert.equal(resolveGuiScriptModule("pst", "Game"), PstGame);
	assert.equal(resolveGuiScriptModule("bg2", "Game"), SharedGame);
	assert.notEqual(PstGame, SharedGame);
	assert.equal(typeof PstGame.EnterGame, "function");
	assert.equal(typeof PstGame.CheckKarachUpgrade, "function");
});

test("EnterGame (Game.py:12–17) sets the party size, the protagonist mode, then PST's HUD", () => {
	const svc = fakeSvc({ partySize: 6 });
	PstGame.EnterGame(svc);
	assert.equal(svc.game.partySize, 6, "GameSetPartySize(MAX_PARTY_SIZE)");
	assert.equal(svc.game.protagonistMode, ProtagonistMode.No, "GameSetProtagonistMode(0)");
	// MessageWindow.OnLoad is the next statement (:16): it loads window 0 first, which is what proves
	// the hand-off happened without reaching into a frozen module namespace.
	assert.deepEqual(
		svc.loaded.slice(0, 1),
		[0],
		"MessageWindow.OnLoad loaded ACTWIN after the setup",
	);
	PstMessage.resetPstMessageWindow();
});

test("EnterGame takes MAX_PARTY_SIZE from the dictionary, not a constant (GameCheck.py:13)", () => {
	const svc = fakeSvc({ partySize: 4 });
	PstGame.EnterGame(svc);
	assert.equal(svc.game.partySize, 4, "the configured party size, not 6");
	PstMessage.resetPstMessageWindow();
});

test("CheckKarachUpgrade only fires for IE_SPECIFIC 7 (Game.py:20–21)", () => {
	const svc = fakeSvc({ pcs: { 3: { [IE.IE_SPECIFIC]: 6 } } });
	assert.equal(PstGame.CheckKarachUpgrade(svc, 3, 20, 10), false);
	assert.deepEqual(svc.items, [], "no item for a non-Dak'kon");
});

test("the fighter-level thresholds pick the suffix (Game.py:26–39)", () => {
	const cases = [
		// [level, levelDiff, expected suffix]
		[9, 1, "3"], // crossing 10
		[6, 1, "2"], // crossing 7
		[3, 1, ""], // crossing 4 → the bare "karach"
		[10, 0, "3"], // a zero diff means oldLevel 0, so level 10 crosses
	];
	for (const [level, diff, suffix] of cases) {
		const svc = fakeSvc({
			pcs: { 1: { [IE.IE_SPECIFIC]: 7, [IE.IE_LEVELFIGHTER]: level, [IE.IE_MORALE]: 10 } },
			rolls: [1],
		});
		// morale 10 with a zero moraleDiff means oldMorale 0, which crosses the 6 band -> prefix "n"
		assert.equal(PstGame.CheckKarachUpgrade(svc, 1, 0, diff), true, `level ${level} diff ${diff}`);
		assert.equal(svc.items[0][1], `nkarach${suffix}`, `suffix for level ${level} diff ${diff}`);
		assert.deepEqual(svc.items[0], [1, `nkarach${suffix}`, 10], "fist slot, karach's default");
	}
});

test("a level below the first threshold is a refusal (Game.py:37–39)", () => {
	const svc = fakeSvc({
		pcs: { 1: { [IE.IE_SPECIFIC]: 7, [IE.IE_LEVELFIGHTER]: 2, [IE.IE_MORALE]: 20 } },
	});
	assert.equal(PstGame.CheckKarachUpgrade(svc, 1, 20, 0), false, "level 2 -> 2 stays under 4");
	assert.deepEqual(svc.items, []);
});

test("the morale thresholds pick the prefix (Game.py:41–54)", () => {
	const cases = [
		// [morale, moraleDiff, expected prefix]
		[15, 1, "g"], // crossing up through 15
		[6, 1, "n"], // crossing up through 6
		[5, -1, "b"], // dropping through 6 from 6
		[14, -1, "n"], // dropping through 15 from 15
		[10, 1, "b"], // 9 -> 10 crosses nothing → the fallback is "b"
	];
	for (const [morale, diff, prefix] of cases) {
		const svc = fakeSvc({
			pcs: { 1: { [IE.IE_SPECIFIC]: 7, [IE.IE_LEVELFIGHTER]: 20, [IE.IE_MORALE]: morale } },
			rolls: [1],
		});
		assert.equal(
			PstGame.CheckKarachUpgrade(svc, 1, diff, 0),
			true,
			`morale ${morale} diff ${diff}`,
		);
		assert.equal(svc.items[0][1], `${prefix}karach3`, `prefix for morale ${morale} diff ${diff}`);
	}
});

test("the roll picks between dak082 and dak083 (Game.py:62–65)", () => {
	// level 9 -> 10 crosses the top threshold, which is what makes the blade appear
	const dak = { 1: { [IE.IE_SPECIFIC]: 7, [IE.IE_LEVELFIGHTER]: 9, [IE.IE_MORALE]: 10 } };
	const one = fakeSvc({ pcs: dak, rolls: [1] });
	PstGame.CheckKarachUpgrade(one, 1, 0, 1);
	assert.deepEqual(one.sounds, ["dak082"], "a 1 plays dak082");

	const two = fakeSvc({ pcs: dak, rolls: [2] });
	PstGame.CheckKarachUpgrade(two, 1, 0, 1);
	assert.deepEqual(two.sounds, ["dak083"], "a 2 plays dak083");
});

test("RunFunction forwards the three arguments to Game.CheckKarachUpgrade (Actions.cpp:3037–3084)", () => {
	// The dispatch was the bug: a `Game` call ran `fn(facade)` and dropped every argument, so
	// `CheckKarachUpgrade(pc, moraleDiff, levelDiff)` always saw undefined and returned false. The rule
	// now lives in its own exported function, so the law is pinned without a live Boot.
	const svc = fakeSvc({
		pcs: { 1: { [IE.IE_SPECIFIC]: 7, [IE.IE_LEVELFIGHTER]: 9, [IE.IE_MORALE]: 10 } },
	});
	const created = dispatchGuiScriptFunction("Game", "CheckKarachUpgrade", "pst", svc, 1, 0, 1);
	assert.equal(created, true, "the three arguments reached the function");
	assert.equal(svc.items.length, 1, "one blade created");
	assert.equal(svc.items[0][1], "nkarach3");
	assert.deepEqual(svc.sounds, ["dak082"]);
});

test("an unbound module with no arguments receives the facade (Interface.cpp:1964–1972)", () => {
	// `PortraitWindow` is not on the bound list, so the facade arrives as the first parameter — here a
	// window, which GetPortraitButtons accepts and turns into six slots.
	const window = {
		getControl: () => new Button(new Region(0, 0, 10, 10)),
	};
	const buttons = dispatchGuiScriptFunction("PortraitWindow", "GetPortraitButtons", "pst", window);
	assert.equal(buttons.length, 6, "the facade slot carried the window through");
});
