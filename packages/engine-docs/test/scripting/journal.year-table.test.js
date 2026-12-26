// SPDX-License-Identifier: GPL-2.0-or-later
// Pins packages/engine-docs/mechanics/scripting/journal.md § "The date stamp": the campaign date is
// *seeded*, not computed from zero. Two thirds of the law lives in the GUIScript, not in
// `GameTime`: `InitJournalWindow` loads `YEARS.2DA` and pre-divides `STARTTIME` by the
// 4500-tick hour (`GUIScripts/bg2/GUIJRNL.py:29–31`, the same lines at bg1 `:25–29`,
// iwd `:26–30` and iwd2 `:24–29`), while `STARTYEAR` is taken as a literal year, and PS:T is
// the one script that keeps `STARTTIME` raw (`pst/GUIJRNL.py:45,349`). `GetGameTime` then adds `days // 365` to that year
// and `days % 365` to that pre-divided day offset (`bg2/GUIJRNL.py:107–116`).
//
// The arithmetic is already pinned by journal.test.js (the 4500/112500/39420000 table) and is
// not repeated here; what this file pins is the seed and the three constants both ends agree
// on, so the page cannot drift into "days since the start of the game".
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { test } from "node:test";

const ORACLE = new URL("../../../../_refs_/gemrb-master/gemrb/GUIScripts/", import.meta.url);
const PORT = new URL("../../../engine/src/GUIScripts/GUIJRNL.js", import.meta.url);
const absent = !existsSync(ORACLE) && "GemRB checkout absent";

const read = (url) => readFileSync(url, "utf8");

test("four timeline games seed the journal date from YEARS.2DA; PS:T takes STARTTIME raw", {
	skip: absent,
}, () => {
	const rows = {};
	for (const game of ["bg2", "bg1", "iwd", "iwd2"]) {
		const py = read(new URL(`${game}/GUIJRNL.py`, ORACLE));
		assert.match(py, /LoadTable\("YEARS"\)/u, `${game} loads YEARS`); // positive control
		const start = py.match(
			/^\s*StartTime = Table\.GetValue\("STARTTIME", "VALUE"\)\s*\/\/\s*4500\s*$/mu,
		);
		const year = py.match(/^\s*StartYear = Table\.GetValue\("STARTYEAR", "VALUE"\)\s*$/mu);
		assert.ok(start, `${game}: STARTTIME is pre-divided by the 4500-tick hour at init`);
		assert.ok(year, `${game}: STARTYEAR is a literal year, never divided`);
		rows[game] = [start[0].trim(), year[0].trim()];
	}
	// Identical in all four timeline games: the date law is generic GemRB, not a BG2 branch (rule 15).
	const bg2Row = rows.bg2.join("|");
	for (const game of ["bg1", "iwd", "iwd2"]) assert.equal(rows[game].join("|"), bg2Row, game);
	// PS:T is the exception the page names: it takes STARTTIME raw and adds each entry's own GameTime,
	// so it has no `// 4500` at init and no GetGameTime-shaped date at all.
	const pst = read(new URL("pst/GUIJRNL.py", ORACLE));
	const start = pst.split("\n").find((line) => line.includes("StartTime = Table")) ?? "";
	assert.match(start, /GetValue\("STARTTIME", "VALUE"\)$/u, "PS:T divides nothing");
	assert.doesNotMatch(
		pst,
		/3800|4500/u,
		"positive control for the negative: no hour constant in PS:T",
	);
});

test("GetGameTime's three constants agree on both ends", { skip: absent }, () => {
	const py = read(new URL("bg2/GUIJRNL.py", ORACLE));
	const body = py.slice(py.indexOf("def GetGameTime"), py.indexOf("def SaveEntry"));
	assert.match(body, /hours = time \/\/ 4500/u);
	assert.match(body, /days = int\(hours \/ 24\)/u);
	assert.match(body, /days \/ 365/u);
	assert.match(body, /StartTime \+ days % 365/u, "the campaign offset is added *after* the modulo");

	// Python's two division operators are different laws: `//` floors (`Math.floor`), `int(a / b)`
	// truncates (`Math.trunc`), and `%` is non-negative, so the port wraps it (JRN30-1, r2124).
	const js = read(PORT);
	assert.match(js, /Math\.floor\(time \/ 4500\)/u, "port: 4500 ticks per hour, floored");
	assert.match(js, /Math\.trunc\(hours \/ 24\)/u, "port: 24 hours per day, truncated");
	assert.match(js, /startYear \+ Math\.trunc\(days \/ 365\)/u, "port: 365 days per year");
	assert.match(
		js,
		/Math\.trunc\(startTime \+ \(\(\(days % 365\) \+ 365\) % 365\)\)/u,
		"port: offset added after a non-negative modulo",
	);
});

test("the port seeds from the same table with the same pre-division", { skip: absent }, () => {
	const js = read(PORT);
	assert.match(js, /loadTable\?\.\("YEARS"\)/u);
	const startLine = js.split("\n").find((line) => line.includes('"STARTTIME"')) ?? "";
	assert.match(startLine, /\/ 4500\);/u, "STARTTIME // 4500 at init, exactly as GUIJRNL.py:30");
	assert.doesNotMatch(startLine.replace("/ 4500", ""), /\//u, "one division, not two");
	const yearLine = js.split("\n").find((line) => line.includes('"STARTYEAR"')) ?? "";
	assert.match(yearLine, /startYear = years\?\./u);
	assert.doesNotMatch(
		yearLine,
		/4500|365|24/u,
		"STARTYEAR is the literal year, exactly as GUIJRNL.py:31",
	);
});
