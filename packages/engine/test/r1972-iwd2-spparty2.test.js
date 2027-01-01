// SPDX-License-Identifier: GPL-2.0-or-later
// r1972 — iwd2/SPParty2.py: create the chosen pre-made party, give each member its feat
// innates through the newly ported IDLUCommon half, then go to the formation screen.

import assert from "node:assert/strict";
import test from "node:test";
import { LogLevel } from "@gemrb-js/formats/core/Logging/Logger.js";
import { addLogWriter, removeLogWriter } from "@gemrb-js/formats/core/Logging/Logging.js";
import { loadPartyCharacters, onLoad } from "../src/GUIScripts/iwd2/SPParty2.js";
import { resolveGuiScriptModule } from "../src/plugins/GUIScript/ScriptModules.js";

function captureLogs(fn) {
	const lines = [];
	const writer = {
		writeLogMessage(m) {
			lines.push({ level: m.level, message: m.message ?? "" });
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

/** A party row with `chars` and a facade that records creation and innate calls. */
function spySvc({ chars = ["A", "B"], row = 1 } = {}) {
	const calls = [];
	const svc = {
		calls,
		getVar: (name) => (name === "PartyIdx" ? row : 0),
		GetINIPartyKey: (tag, key, def) => {
			if (tag !== "Party 1") return def;
			const index = Number(String(key).replace("Char", "")) - 1;
			return chars[index] ?? def;
		},
		createPlayer: (ref, slot, imported) => calls.push(["createPlayer", ref, slot, imported]),
		setNextScript: (name) => calls.push(["setNextScript", name]),
		// IDLUCommon's fixed-list calls
		HasFeat: (_pc, feat) => {
			calls.push(["HasFeat", feat]);
			return 0;
		},
		CountSpells: () => 0,
		RemoveSpell: (_pc, spell) => calls.push(["RemoveSpell", spell]),
		GetPlayerStat: () => 0,
		LoadTable: () => null,
	};
	svc.gs = svc;
	return svc;
}

test("r1972 SPParty2 creates Char1..CharN with CreatePlayer(name, slot, 1) (SPParty2.py:16–28)", () => {
	const svc = spySvc();
	assert.equal(loadPartyCharacters(svc), 2);
	assert.deepEqual(
		svc.calls.filter((c) => c[0] === "createPlayer"),
		[
			["createPlayer", "A", 1, 1],
			["createPlayer", "B", 2, 1],
		],
	);
});

test("r1972 each created character gets the feat innates (SPParty2.py:27)", () => {
	const svc = spySvc();
	loadPartyCharacters(svc);
	assert.deepEqual(
		svc.calls.filter((c) => c[0] === "HasFeat").length >= 2,
		true,
		"the fixed feat list ran for the created members",
	);
	assert.deepEqual(
		svc.calls.filter((c) => c[0] === "RemoveSpell").slice(0, 2),
		[
			["RemoveSpell", "SPIN111"],
			["RemoveSpell", "SPIN197"],
		],
		"starting with the wildshape boar payload (:196)",
	);
});

test("r1972 OnLoad creates the party and hands over to the formation screen (SPParty2.py:10–13)", () => {
	const svc = spySvc();
	assert.equal(onLoad(svc), 2);
	assert.deepEqual(svc.calls.at(-1), ["setNextScript", "SPPartyFormation"]);
});

test("r1972 an empty party row is a logged error, not a silent walk-on (rule 12)", () => {
	const svc = spySvc({ chars: [] });
	let created;
	const lines = captureLogs(() => {
		created = onLoad(svc);
	});
	assert.equal(created, 0);
	assert.equal(lines.at(-1).level, LogLevel.ERROR);
	assert.match(lines.at(-1).message, /no characters in party row/);
	assert.deepEqual(svc.calls.at(-1), ["setNextScript", "SPPartyFormation"]);
});

test("r1972 SPParty2 resolves from the iwd2 overlay only (rule 15)", () => {
	assert.equal(typeof resolveGuiScriptModule("iwd2", "SPParty2").onLoad, "function");
	assert.equal(resolveGuiScriptModule("bg2", "SPParty2"), undefined);
});
