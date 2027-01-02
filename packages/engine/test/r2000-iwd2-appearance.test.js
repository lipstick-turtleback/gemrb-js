// SPDX-License-Identifier: GPL-2.0-or-later
// r2000 — iwd2/Appearance.py (GUICG13): the colour page. Its laws are the portrait-row
// lookup (by name, with the gender fallback), the colour set the portrait implies, the
// IWD2 "G11" stance, and the fact that only Done writes the seven stats.

import assert from "node:assert/strict";
import test from "node:test";
import { LogLevel } from "@gemrb-js/formats/core/Logging/Logger.js";
import { addLogWriter, removeLogWriter } from "@gemrb-js/formats/core/Logging/Logging.js";
import { IE } from "@gemrb-js/formats/includes/ie_stats.js";
import { Table } from "../src/core/Table.js";
import {
	backPress,
	getStats,
	nextPress,
	onLoad,
	resetAppearanceState,
} from "../src/GUIScripts/iwd2/Appearance.js";
import { getStanceAnim, setStanceAnim } from "../src/GUIScripts/PaperDoll.js";

function captureLogs(fn) {
	const lines = [];
	const writer = {
		writeLogMessage(m) {
			lines.push({ level: m.level, owner: m.owner ?? "", message: m.message ?? "" });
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

/**
 * `pictures.2da`: a male row first and a female row second, both keyed by the portrait name
 * the character carries. `colorStatsFromPortrait` reads MINOR/MAJOR/SKIN/HAIR off the row.
 */
function picturesTable() {
	return new Table(
		// GemRB's own table has the last two headings the wrong way round (DOLLCOLOR-1)
		"2DA V1.0\n*\nGENDER MINOR MAJOR HAIR SKIN\n" +
			"HUMANM 1 2 3 4 5\nHUMANF 2 6 7 8 9\nELFM 1 10 11 12 13",
	);
}

/** The chargen slot: one actor whose stats the colour page writes through SetPLT. */
function scene({ gender = 2, portrait = "HUMANF", tables = new Map(), paperDoll = null } = {}) {
	const log = { next: [], stats: {}, loaded: [], tablesRead: [] };
	const written = {};
	const actor = {
		getStat: (stat) => written[stat] ?? 0,
		setBase: (stat, value) => {
			written[stat] = value;
		},
		createDerivedStats() {},
		services: null,
	};
	const svc = {
		gameType: "iwd2",
		log,
		written,
		actor,
		hasFeature: null,
		getVar: (name) => (name === "Slot" ? 1 : null),
		GetVar: (name) => svc.getVar(name),
		getPlayer: () => actor,
		GetPlayerStat: () => gender,
		// the hero has no portrait yet, the choice is a token (DOLLCOLOR-1)
		GetPlayerPortrait: () => ({ ResRef: "None", Sprite: null }),
		GetToken: (name) => (name === "LargePortrait" ? portrait : ""),
		loadTable: (name) => {
			log.tablesRead.push(name);
			return tables.get(String(name).toLowerCase()) ?? null;
		},
		LoadTable: (name) => svc.loadTable(name),
		getString: (ref) => `[${ref}]`,
		SetNextScript: (name) => log.next.push(name),
		loadWindow: (id, pack) => {
			log.loaded.push([id, pack]);
			return paperDoll;
		},
		gs: { gameData: { loadTable: (name) => tables.get(String(name).toLowerCase()) ?? null } },
	};
	return svc;
}

test("Appearance.py:24–29 — the colours come from the chosen portrait's row", () => {
	resetAppearanceState();
	setStanceAnim("");
	const svc = scene({
		tables: new Map([["pictures", picturesTable()]]),
		gender: 2,
		portrait: "HUMANF",
	});
	// The paperdoll window itself is the shared module's law (gui-paperdoll.test.js); here
	// the page's own share is the colour set it hands over, so the window is refused and the
	// refusal is what the page logs.
	const lines = captureLogs(() => assert.equal(onLoad(svc), null));

	assert.ok(
		lines.some(
			(line) => line.owner === "Appearance" && /paperdoll window is unavailable/.test(line.message),
		),
		"the missing window is named (rule 12)",
	);
	assert.deepEqual(svc.log.loaded, [[13, "GUICG"]], ":28 — GUICG window 13");
	const stats = getStats();
	assert.equal(stats[IE.IE_MINOR_COLOR], 6, ":36 — HUMANF MINOR");
	assert.equal(stats[IE.IE_MAJOR_COLOR], 7, ":37 — MAJOR");
	assert.equal(stats[IE.IE_SKIN_COLOR], 8, ":38 — SKIN");
	assert.equal(stats[IE.IE_HAIR_COLOR], 9, ":41 — HAIR");
	assert.equal(stats[IE.IE_METAL_COLOR], 30 * 0x01010101, "the metal of the original");
	assert.equal(stats[IE.IE_LEATHER_COLOR], 23 * 0x01010101, "its leather");
	assert.equal(stats[IE.IE_ARMOR_COLOR], 30 * 0x01010101, "its armour");
	assert.equal(getStanceAnim(), "G11", ":16 — the IWD2 stance is installed by this page");
});

test("GUIPortraitCommon.py:155–160 — a portrait of the wrong gender follows the gender", () => {
	resetAppearanceState();
	const svc = scene({
		tables: new Map([["pictures", picturesTable()]]),
		gender: 2, // the female set
		portrait: "HUMANM", // but the character's portrait names the male row
	});
	captureLogs(() => onLoad(svc));
	// HUMANM is GENDER 1, so FindPortraitTableRowName falls back to the first GENDER 2 row.
	assert.equal(getStats()[IE.IE_MINOR_COLOR], 6, "the female row's colours");
});

test("Appearance.py:41–46 — Done writes all seven colour stats, then the voiceset page", () => {
	resetAppearanceState();
	const svc = scene({ tables: new Map([["pictures", picturesTable()]]) });
	captureLogs(() => onLoad(svc));
	nextPress(svc);
	const written = svc.written;
	assert.equal(Object.keys(written).length, 7, ":44 — SaveStats writes every band");
	assert.equal(written[IE.IE_HAIR_COLOR], 9);
	assert.equal(written[IE.IE_SKIN_COLOR], 8);
	assert.deepEqual(svc.log.next, ["CSound"], ":45 — character sound");
});

test("Appearance.py:36–39 — Back leaves the colours alone and returns to the previous step", () => {
	resetAppearanceState();
	const svc = scene({ tables: new Map([["pictures", picturesTable()]]) });
	captureLogs(() => onLoad(svc));
	backPress(svc);
	assert.deepEqual(svc.log.next, ["CharGen7"], ":38");
	assert.deepEqual(svc.written, {}, ":37 — nothing is saved on the way out");
});

test("Appearance.py:25 — a missing pictures.2da is refused and named", () => {
	resetAppearanceState();
	const svc = scene({ tables: new Map() });
	const lines = captureLogs(() => assert.equal(onLoad(svc), null));
	assert.ok(
		lines.some(
			(line) => line.level <= LogLevel.ERROR && /pictures\.2da is not loaded/.test(line.message),
		),
		"the missing table is logged (rule 12)",
	);
});
