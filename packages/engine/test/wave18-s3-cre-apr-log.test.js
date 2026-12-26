// W18-S3-03 (Wave-18 S3-03) — the CRE writer's unusual-APR diagnostic.
//
// CREImporter.cpp:2077–2086 folds the player's APR for the record
// (`tmpByte -= 2 * IsDualWielding() + GetStyleExtraAPR(…)`) and then reports the value it had to
// normalise: `if (tmpByte != 2) Log(DEBUG, "CREImporter", "Detected creature '{}' with uncommon
// APR: {}", GetName(), tmpByte / 2)`. The port kept the arithmetic byte for byte and dropped the
// line — on the save path (`Interface::WriteCharacter` → PutActor → PutPlayerCharacter), so a
// party member whose APR had to be rewritten left no trace.
//
// The law pinned here: the DEBUG line names the creature and the halved (to-be-stored) figure
// whenever the folded byte is not 2, and nothing is logged when it is.
// SPDX-License-Identifier: GPL-2.0-or-later

import assert from "node:assert/strict";
import test from "node:test";

import { LogLevel } from "@gemrb-js/formats/core/Logging/Logger.js";
import {
	addLogWriter,
	removeLogWriter,
	toggleLogging,
} from "@gemrb-js/formats/core/Logging/Logging.js";
import { IE } from "@gemrb-js/formats/includes/ie_stats.js";
import { Actor } from "../src/core/Scriptable/Actor.js";
import { CREVersion } from "../src/core/versions.js";
import { exportCreature } from "../src/plugins/CREImporter/CREImporter.js";

// Logging.cpp:28–36 — a main Logger must exist before a writer receives anything.
toggleLogging(true);
const lines = [];
const writer = {
	writeLogMessage(msg) {
		if (msg.owner === "CREImporter") lines.push([msg.level, msg.message]);
	},
	flush() {},
};
addLogWriter(writer);
const taken = () => lines.splice(0, lines.length);

/** slottype that resolves to no slot, so PutInventory writes nothing. */
const services = {
	gameData: { loadTable: (name) => (name === "slottype" ? { findTableValue: () => -1 } : null) },
};

/** A party PC of a player class, written as BG2's V1.1 (the only versions the port writes). */
function pc({ apr, dualWield = false, styleExtraAPR = 0 }) {
	const actor = new Actor();
	actor.creVersion = CREVersion.V1_1;
	actor.InParty = true;
	actor.hasPlayerClass = () => true;
	actor.isDualWielding = () => dualWield;
	actor.getStyleExtraAPR = () => ({ apr: styleExtraAPR });
	actor.BaseStats[IE.IE_NUMBEROFATTACKS] = apr;
	return actor;
}

test("an uncommon folded APR logs the halved value it stores (CREImporter.cpp:2083–2085)", () => {
	taken();
	// 4 APR − nothing = 4, which the writer halves to 2
	const cre = exportCreature(pc({ apr: 4 }), services);
	assert.equal(cre.numAttacks, 2, "even APR is stored as apr/2 (:2095–2098)");
	const [logged] = taken();
	assert.ok(logged, "the diagnostic is not dropped");
	assert.equal(logged[0], LogLevel.DEBUG, "upstream logs it at DEBUG");
	assert.equal(logged[1], "Detected creature '' with uncommon APR: 2", "tmpByte / 2, not tmpByte");
});

test("the odd-byte +6 encoding logs the pre-encoding figure (:2083, :2095–2096)", () => {
	taken();
	const cre = exportCreature(pc({ apr: 3 }), services);
	assert.equal(cre.numAttacks, Math.trunc(3 / 2) + 6, "an odd byte becomes trunc(apr/2) + 6");
	const [logged] = taken();
	assert.equal(logged?.[1], "Detected creature '' with uncommon APR: 1", "C's truncating division");
});

test("the fold is logged, not the raw byte: dual-wield and style APR come off first", () => {
	taken();
	// 6 APR − 2 (dual wield) = 4 → the same uncommon value the raw byte would have hidden
	exportCreature(pc({ apr: 6, dualWield: true }), services);
	assert.equal(taken()[0]?.[1], "Detected creature '' with uncommon APR: 2", "the folded byte");
});

test("a folded APR of 2 is silent — upstream normalises nothing there (:2083)", () => {
	taken();
	const cre = exportCreature(pc({ apr: 2 }), services);
	assert.equal(cre.numAttacks, 1, "2 halves to 1");
	assert.deepEqual(taken(), [], "no line for the common case");
	// and 4 with dual wield is also a folded 2
	exportCreature(pc({ apr: 4, dualWield: true }), services);
	assert.deepEqual(taken(), [], "the fold, not the base stat, decides");
});

test("a non-party creature is never folded, so never reported (:2078)", () => {
	taken();
	const monster = pc({ apr: 4 });
	monster.InParty = false;
	const cre = exportCreature(monster, services);
	assert.equal(cre.numAttacks, 2, "4/2, with no fold in between");
	assert.deepEqual(taken(), [], "InParty && HasPlayerClass gate the whole block");
});

test.after(() => removeLogWriter(writer));
