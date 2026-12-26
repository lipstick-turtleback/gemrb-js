// SPDX-License-Identifier: GPL-2.0-or-later
// r1984 — iwd2/GUIREC.py:809–852, DisplaySkills: the skills and feats page.

import assert from "node:assert/strict";
import test from "node:test";
import { LogLevel } from "@gemrb-js/formats/core/Logging/Logger.js";
import {
	addLogWriter,
	getMainLogLevel,
	setMainLogLevel,
	toggleLogging,
} from "@gemrb-js/formats/core/Logging/Logging.js";
import { IE } from "@gemrb-js/formats/includes/ie_stats.js";
import { displaySkills } from "../src/GUIScripts/iwd2/GUIREC.js";
import { PY_BINDINGS } from "../src/plugins/GUIScript/GUIScript.js";

/* ---------------------------------------------------------------- fixtures */

/** Collect the engine's log lines while `fn` runs (rule 12: refusals must be visible). */
function captureLogs(fn) {
	const lines = [];
	toggleLogging(true);
	addLogWriter({
		writeLogMessage(m) {
			lines.push({ level: m.level, message: m.message ?? "" });
		},
		flush() {},
	});
	const previous = getMainLogLevel();
	setMainLogLevel(LogLevel.INTERNAL);
	try {
		fn();
		return lines;
	} finally {
		setMainLogLevel(previous);
	}
}

/**
 * A 2DA stand-in with `getRowCount` + `queryField(row, col)`, which is all the page reads. The
 * cells are keyed by column index, because the page addresses columns numerically
 * (`GetValue(i, 1, GTV_REF)`).
 */
function table(rows) {
	return {
		rows,
		getRowCount: () => rows.length,
		queryField: (row, col) => {
			const cell = rows[row];
			if (!cell) return "";
			const value = cell[col];
			return value === undefined ? "" : String(value);
		},
	};
}

function area() {
	return {
		text: "",
		appendText(chunk) {
			this.text += chunk;
		},
	};
}

/**
 * The GemRB facade. `stats` is keyed by stat id; `statsBase` is the unmodified read
 * (`GetPlayerStat(pc, stat, 1)`), `feats` the feat rows the actor has taken.
 */
function fakeSvc({ tables = {}, stats = {}, statsBase = {}, feats = [], strings = {} } = {}) {
	const pc = { Tag: "PC" };
	const getString = typeof strings === "function" ? strings : (ref) => strings[ref] ?? `str${ref}`;
	const svc = {
		pc,
		GetString: getString,
		getString,
		// the real binding (GUIScript.cpp:1381–1397), so the fake area must have the real `appendText`
		TextArea_Append: (ta, text, flags) => PY_BINDINGS.TextArea_Append(svc, ta, text, flags),
		LoadTable: (name) => tables[name] ?? null,
		getPlayerStat: (_actor, stat, base = 0) => (base ? statsBase[stat] : stats[stat]) ?? 0,
		HasFeat: (_actor, feat) => (feats.includes(feat) ? 1 : 0),
	};
	return svc;
}

/** skillsta.2da's shape: column 0 is the stat *name* (unhardcoded/iwd2/skillsta.2da). */
const skillsta = (names) => table(names.map((stat) => ({ 0: stat })));

/** skills.2da's shape: column 1 is the name strref, column 3 the UNTRAINED flag. */
const skills = (rows) => table(rows.map(([ref, untrained]) => ({ 1: ref, 3: untrained })));

/** featreq.2da's shape here: column 0 carries the stat behind the row (0 when there is none). */
const featreq = (stats) => table(stats.map((stat) => ({ 0: stat })));

/** feats.2da's shape: column 1 is the name strref. */
const feats = (refs) => table(refs.map((ref) => ({ 1: ref })));

const names = { 11983: "Skills", 36361: "Feats", 1: "Alchemy", 2: "Bluff", 3: "Concentration" };
const strings = (ref) => names[ref] ?? `str${ref}`;

/* -------------------------------------------------------------------- page */

test("GUIREC.py:809–852 — the skills half prints its heading, its rows and a blank line", () => {
	const svc = fakeSvc({
		tables: {
			// three rows: trained with a bonus, untrained and equal, untrained and boosted
			skillsta: skillsta(["ALCHEMY", "BLUFF", "CONCENTRATION"]),
			skills: skills([
				[1, 0], // Alchemy: untrained (0), value differs from base → "value (base)"
				[2, 1], // Bluff: trained, value == base > 0 → bare value
				[3, 1], // Concentration: trained, value > base → "value (base)"
			]),
			featreq: featreq([0]),
			feats: feats([9]),
		},
		stats: {
			[IE.IE_ALCHEMY]: 4,
			[IE.IE_BLUFF]: 3,
			[IE.IE_CONCENTRATION]: 6,
		},
		statsBase: {
			[IE.IE_ALCHEMY]: 1,
			[IE.IE_BLUFF]: 3,
			[IE.IE_CONCENTRATION]: 2,
		},
		strings,
	});
	const a = area();
	displaySkills(svc, svc.pc, a);
	assert.ok(a.text.startsWith("[color=ffff00]Skills[/color]\n"), a.text);
	// untrained + boosted → value (base)
	assert.ok(a.text.includes("[p]Alchemy: 4 (1)[/p]"), a.text);
	// trained and the modified value still equals the base → the bare value
	assert.ok(a.text.includes("[p]Bluff: 3[/p]"), a.text);
	// trained with a bonus → value (base)
	assert.ok(a.text.includes("[p]Concentration: 6 (2)[/p]"), a.text);
	assert.ok(a.text.includes("\n[color=ffff00]Feats[/color]\n"), a.text);
});

test("GUIREC.py:833–837 — zero skills and untrained-and-unspent rows are not shown", () => {
	const svc = fakeSvc({
		tables: {
			skillsta: skillsta(["ALCHEMY", "BLUFF", "CONCENTRATION"]),
			skills: skills([
				[1, 1], // trained at 0 → value 0 is not > 0, and base 0 is falsy → hidden
				[2, 0], // untrained at 0 → hidden
				[3, 1], // trained, base 0, value 2 → value (base)
			]),
			featreq: featreq([0]),
			feats: feats([9]),
		},
		stats: { [IE.IE_CONCENTRATION]: 2 },
		statsBase: {},
		strings,
	});
	const a = area();
	displaySkills(svc, svc.pc, a);
	assert.equal(a.text.includes("Alchemy"), false, "a zero skill is hidden");
	assert.equal(a.text.includes("Bluff"), false, "an untrained zero skill is hidden");
	assert.ok(a.text.includes("[p]Concentration: 2 (0)[/p]"), a.text);
});

test("GUIREC.py:826–828 — a feat taken prints its stat as the level, a statless one its name", () => {
	const svc = fakeSvc({
		tables: {
			skillsta: skillsta([]),
			skills: skills([]),
			// feat 0 carries a stat (the modal feats do), feat 1 carries none, feat 2 is not taken
			featreq: featreq([0x1004, 0, 0x1004]),
			feats: feats([11, 12, 13]),
		},
		stats: { [0x1004]: 3 },
		feats: [0, 1],
		strings,
	});
	const a = area();
	displaySkills(svc, svc.pc, a);
	assert.ok(a.text.includes("[p]str11: 3[/p]"), "the taken feat with a stat prints its level");
	assert.ok(a.text.includes("[p]str12[/p]"), "a statless feat prints its bare name");
	assert.equal(a.text.includes("str13"), false, "an untaken feat is not listed");
});

test("GUIREC.py:839 — the rows are sorted by name, not by table order", () => {
	const svc = fakeSvc({
		tables: {
			skillsta: skillsta(["BLUFF", "ALCHEMY"]),
			skills: skills([
				[2, 1],
				[1, 1],
			]),
			featreq: featreq([]),
			feats: feats([]),
		},
		stats: { [IE.IE_ALCHEMY]: 1, [IE.IE_BLUFF]: 1 },
		statsBase: { [IE.IE_ALCHEMY]: 1, [IE.IE_BLUFF]: 1 },
		strings,
	});
	const a = area();
	displaySkills(svc, svc.pc, a);
	const alchemy = a.text.indexOf("Alchemy");
	const bluff = a.text.indexOf("Bluff");
	assert.ok(alchemy >= 0 && bluff > alchemy, "Alchemy is printed before Bluff");
});

test("GUIREC.py:811–816 — a missing table is reported with its name (rule 12)", () => {
	const svc = fakeSvc({ tables: {}, strings });
	const lines = captureLogs(() => {
		const a = area();
		displaySkills(svc, svc.pc, a);
		// only the separator between the two halves is painted, no headings or rows
		assert.equal(a.text, "\n", "nothing is painted without the tables");
	});
	const messages = lines.map((l) => l.message);
	assert.equal(
		messages.filter((m) => m.includes("DisplaySkills: skills is missing")).length,
		1,
		`got ${JSON.stringify(messages)}`,
	);
	assert.equal(
		messages.filter((m) => m.includes("DisplaySkills: feats is missing")).length,
		1,
		`got ${JSON.stringify(messages)}`,
	);
	assert.ok(
		lines.some((l) => l.level === LogLevel.ERROR),
		"the refusal is an ERROR",
	);
});
