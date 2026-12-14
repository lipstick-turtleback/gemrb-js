// SPDX-License-Identifier: GPL-2.0-or-later
// PSTEE-5 (docs/engine/archive/audits/audit-pstee-actions-triggers-2026-12-14.md): PST:EE's
// ACTION.IDS / TRIGGER.IDS rows that share a value or rename a classic name.
import assert from "node:assert/strict";
import { test } from "node:test";
import { UNHARDCODED_BG2EE } from "../src/data/unhardcoded/index.js";
import { initializeIEScript, parseIds, Table } from "../src/index.js";

function setup(action, trigger) {
	const logs = [];
	const tables = {
		action: parseIds(action, "action"),
		trigger: parseIds(trigger, "trigger"),
		object: parseIds("IDS\n1 Myself", "object"),
		instant: parseIds("IDS\n0 NoAction", "instant"),
	};
	initializeIEScript({
		loadSymbol: (name) => tables[name],
		loadTable: () => new Table(UNHARDCODED_BG2EE["script.2da"]),
		log: (level, message) => logs.push(`${level}: ${message}`),
	});
	return logs;
}

test("PSTEE-5: PST:EE's same-value action pairs are synonyms, as upstream binds one function to both", () => {
	// The rows as PST:EE's ACTION.IDS writes them (GameScript.cpp:558/957, 564/1003, 916–917, 875/879).
	const logs = setup(
		[
			"IDS V1.0",
			"29 RunAwayFrom(O:Creature*,I:Time*)",
			"29 RunAwayFromEx(O:Creature*,I:Time*AITime,I:NoAttacks*Boolean)",
			"181 ReallyForceSpell(O:Target,I:Spell*Spell)",
			"181 ReallyForceSpellLevel(O:Target*,I:Spell*Spell,I:CastLevel*)",
			"391 ChangeFaction(O:Object*,I:Value*Faction)",
			"391 SetFaction(O:Object*,I:Value*Faction)",
			"392 ChangeTeam(O:Object*,I:Value*Team)",
			"392 SetTeam(O:Object*,I:Value*Team)",
			"459 StartCutScenePST(S:CutScene*,I:Value*)",
		].join("\n"),
		[
			"IDS V1.0",
			"0x4111 NearSavedLocationPST(I:Range*)",
			"0x40E4 NearSavedLocation(O:Object*,S:Global*,I:Range*)",
		].join("\n"),
	);
	assert.deepEqual(
		logs.filter((l) => l.includes("is in collision with")),
		[],
		"no false collisions",
	);
	// StartCutScenePST → StartCutScene (IESDP 459-pstee); NearSavedLocationPST → NearSavedLocation.
	assert.deepEqual(
		logs.filter((l) => /couldn't assign function to (action|trigger)/i.test(l)),
		[],
		"both PST:EE names bind",
	);
});

test("PSTEE-5: a genuine collision still warns (NullDialog / ExtraProficiency mask to 0x10d)", () => {
	const logs = setup(
		"IDS V1.0\n0 NoAction()",
		[
			"IDS V1.0",
			"0x410d ExtraProficiency(O:Object*,I:Value*)",
			"0x010d NullDialog(O:Object*)",
		].join("\n"),
	);
	assert.equal(logs.filter((l) => l.includes("is in collision with")).length, 1);
});
