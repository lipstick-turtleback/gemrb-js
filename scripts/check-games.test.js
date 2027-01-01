// SPDX-License-Identifier: GPL-2.0-or-later
import assert from "node:assert/strict";
import test from "node:test";
import { problems } from "./check-games.mjs";

const S = "packages/engine/src/GUIScripts/";
const G = "packages/game-profiles/src/";
const file = (path, text) => ({ path, text });
const allowed = new Map([[`${S}A.js`, 1]]);

test("a game check beyond the allowed number is refused, in a comment it does not count", () => {
	const one = "if (isBG2EE(svc)) return; // isBGEE(svc)\n/* isBGEE(svc) */";
	assert.deepEqual(problems([file(`${S}A.js`, one)], allowed), []);
	assert.match(
		problems([file(`${S}A.js`, `${one}\nisIWDEE(svc);`)], allowed)[0],
		/2 times.*1 allowed/,
	);
	assert.match(problems([file(`${S}B.js`, one)], allowed)[0], /B\.js asks 1 times.*0 allowed/);
	assert.match(problems([file(`${S}A.js`, "")], allowed)[0], /lower its number from 1/);
	assert.deepEqual(problems([file(`${S}GameCheck.js`, one)], allowed), []);
});

test("only the index of the profiles is imported", () => {
	const from = (name) => file(`${S}B.js`, `import { x } from "../games/${name}.js";`);
	assert.deepEqual(problems([from("index")]), []);
	assert.match(
		problems([file(S + "A.js", 'import { bgee } from "@gemrb-js/game-profiles/bgee.js";')])[0],
		/directly/,
	);
	assert.match(problems([from("bgee")])[0], /imports games\/bgee\.js/);
});

test("the ids asked for and the ids listed are the same", () => {
	const ask = file(`${S}B.js`, 'corrects(svc, "ROW-1") || corrects(services, "BG2PAGES-1")');
	const list = (...ids) => file(`${G}ee.js`, `[${ids.map((id) => `"${id}"`)}]`);
	assert.deepEqual(problems([ask, list("ROW-1", "BG2PAGES-1")]), []);
	assert.match(problems([ask, list("ROW-1")])[0], /asks for BG2PAGES-1, which no profile has/);
	assert.match(problems([ask, list("ROW-1", "BG2PAGES-1", "OLD-2")])[0], /lists OLD-2/);
});

test("boot and the search path must get game names from installation data", () => {
	for (const path of ["boot.js", "core/Resources/game-sources.js"]) {
		const findings = problems([file("packages/engine/src/" + path, 'return "iwdee";')], new Map());
		assert.match(findings[0], /names a game 1 times.*0 allowed/);
	}
});

test("the scripts and tables of one game are reached through their registries", () => {
	const core = (text) => problems([file("packages/engine/src/core/A.js", text)]);
	assert.match(core('import { a } from "../GUIScripts/pst/GUIREC.js";')[0], /script of one game/);
	assert.deepEqual(core('import { a } from "../GUIScripts/GUIREC.js";'), []);
	assert.match(core('import { UNHARDCODED_BG2 } from "../data/x.js";')[0], /tables of one game/);
	assert.deepEqual(core('import { UNHARDCODED_BY_TYPE } from "../data/x.js";'), []);
});

test("a check for a family of games outside the scripts is counted", () => {
	const text = "if (isAnyEE(svc) && !isPST(svc)) return;";
	const path = "packages/engine/src/core/A.js";
	const ask = (most) => problems([file(path, text)], new Map(), new Map([[path, most]]));
	assert.match(ask(0)[0], /2 times for a family.*0 allowed/);
	assert.deepEqual(ask(2), []);
	assert.match(ask(3)[0], /lower its number from 3/);
	assert.deepEqual(problems([file(`${S}B.js`, text)], new Map()), []);
});
