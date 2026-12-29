// SPDX-License-Identifier: GPL-2.0-or-later
// Chapter: packages/engine-docs/mechanics/scripting/journal.md §"From a reply to a journal mutation"
//
// The page's section-map table splits the profiles in two: BG2, BG:EE and BG2:EE map a
// transition's bits through `DialogHandler::sectionMap`, every other game reports `Main`.
// That split is not a convention — it is `JournalHasSections` in each profile's
// `unhardcoded/<game>/gemrb.ini` (`core/DialogHandler.cpp:27–33` reads the feature), and
// IWD:EE has no profile at all: `unhardcoded/` ships no `iwdee/gemrb.ini` and the only IWD
// autodetect hints are `how` and `iwd` (`GUIScripts/iwd/Autodetect.py:23–27`), so GemRB runs
// IWD:EE on the `iwd` profile with sections off. The port deviates there on purpose —
// `iwdee-patch.js:161` sets the feature to 1 — so the page has to name both sides.
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { test } from "node:test";

const ORACLE = new URL("../../../../_refs_/gemrb-master/gemrb/", import.meta.url);
const PORT_PATCH = new URL("../../../engine/src/data/unhardcoded/iwdee-patch.js", import.meta.url);
const PAGE = new URL("../../mechanics/scripting/journal.md", import.meta.url);
const absent = !existsSync(ORACLE) && "GemRB checkout absent";

const sections = (game) => {
	const ini = readFileSync(new URL(`unhardcoded/${game}/gemrb.ini`, ORACLE), "utf8");
	const found = ini.match(/^JournalHasSections\s*=\s*(\d+)\s*$/mu);
	assert.ok(found, `${game}/gemrb.ini still declares JournalHasSections`);
	return Number(found[1]);
};

test("only the three sectioned profiles set JournalHasSections", { skip: absent }, () => {
	assert.deepEqual(
		{
			bg2: sections("bg2"),
			bgee: sections("bgee"),
			bg2ee: sections("bg2ee"),
			bg1: sections("bg1"),
			iwd: sections("iwd"),
			how: sections("how"),
			iwd2: sections("iwd2"),
			pst: sections("pst"),
		},
		{ bg2: 1, bgee: 1, bg2ee: 1, bg1: 0, iwd: 0, how: 0, iwd2: 0, pst: 0 },
		"the table's two columns, profile by profile",
	);
	// Positive control for the two negatives below: the walked directories exist at all.
	assert.ok(existsSync(new URL("unhardcoded/iwd/", ORACLE)));
	assert.ok(existsSync(new URL("GUIScripts/iwd/Autodetect.py", ORACLE)));
	assert.equal(
		existsSync(new URL("unhardcoded/iwdee/gemrb.ini", ORACLE)),
		false,
		"no iwdee profile",
	);
	assert.equal(
		existsSync(new URL("GUIScripts/iwdee/Autodetect.py", ORACLE)),
		false,
		"no iwdee game type",
	);
});

test("no autodetect module can name iwdee, so IWD:EE resolves to the iwd profile", {
	skip: absent,
}, () => {
	const iwd = readFileSync(new URL("GUIScripts/iwd/Autodetect.py", ORACLE), "utf8");
	assert.deepEqual(
		[...iwd.matchAll(/AddGameTypeHint\s*\("(\w+)"/gu)].map(([, hint]) => hint),
		["how", "iwd"],
		"the IWD branch offers how or iwd and nothing else",
	);
	// A sweep that finds no hint anywhere would prove nothing, so pin one positive hit first.
	const bg = readFileSync(new URL("GUIScripts/bg2/Autodetect.py", ORACLE), "utf8");
	assert.match(bg, /AddGameTypeHint\s*\("bg2"/u, "positive control: hints are parseable");
	for (const game of ["bg1", "bg2", "demo", "iwd", "iwd2", "pst", "test"]) {
		const py = readFileSync(new URL(`GUIScripts/${game}/Autodetect.py`, ORACLE), "utf8");
		assert.doesNotMatch(py, /"iwdee"/u, `${game} cannot claim the IWD:EE game type`);
	}
});

test("the port's IWD:EE patch turns sections on, and the page names both sides", {
	skip: absent,
}, () => {
	const patch = readFileSync(PORT_PATCH, "utf8");
	const line = patch.split("\n").findIndex((text) => text.startsWith("JournalHasSections")) + 1;
	assert.match(patch, /^JournalHasSections = 1$/mu);
	const page = readFileSync(PAGE, "utf8");
	assert.match(
		page,
		new RegExp(`\`iwdee-patch\\.js:${line}\``, "u"),
		`the page cites the deviation at its line (${line})`,
	);
	assert.match(page, /BG2, BG:EE, BG2:EE with sections/u);
	assert.match(page, /resolves to the `iwd` profile — sections off/u);
});
