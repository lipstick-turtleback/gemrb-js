// SPDX-License-Identifier: GPL-2.0-or-later
// Spec: docs/engine/mechanics/scripting/variables.md
import assert from "node:assert/strict";
import test from "node:test";
import { actionLinksBatch } from "../../../packages/engine/src/core/GameScript/ActionLinks.js";
import {
	variableActionLinks,
	variableTriggerLinks,
} from "../../../packages/engine/src/core/GameScript/VariableLinks.js";
import { ieVarsMap, Point, ScriptVariables } from "../../../packages/engine/src/index.js";

function fixture(options) {
	const area = { locals: new ieVarsMap() };
	const sender = { locals: new ieVarsMap(), getCurrentArea: () => area };
	const game = {
		locals: new ieVarsMap(),
		kaputz: new ieVarsMap(),
		findMap: (k) => (k === "AR1234" ? 0 : -1),
		getMap: () => area,
	};
	const variables = new ScriptVariables(game, options);
	const set = (name, value, context) => variables.setVariable(sender, name, value, context);
	const get = (name, context) => variables.checkVariable(sender, name, context);
	const handlers = new Map([...actionLinksBatch, ...variableActionLinks]);
	const predicates = new Map(variableTriggerLinks);
	const call = (name, a, n, b = "") =>
		handlers.get(name)(
			sender,
			{ string0Parameter: a, string1Parameter: b, int0Parameter: n },
			{ variables },
		);
	const check = (name, a, n, b = "") =>
		Boolean(
			predicates.get(name)(
				sender,
				{ string0Parameter: a, string1Parameter: b, int0Parameter: n },
				{ variables },
			),
		);
	return { area, sender, game, variables, set, get, call, check };
}

test("missing, invalid and stored zero have distinct lookup and creation rules", () => {
	const { game, area, check, set, get } = fixture();
	assert.equal(check("global", "ar9999x", 0), false);
	assert.equal(get("ar9999x"), null);
	assert.equal(check("global", "ar1234x", 0), true);
	assert.equal(area.locals.size, 0);
	set("MYAREA:X", 0);
	assert.equal(area.locals.size, 1);
	set("ar1234x", 5);
	assert.equal(get("myareaX"), 5);
	assert.equal(area.locals.size, 1);
	set("localsX", 7, "GLOBAL");
	assert.equal(get("globallocalsx"), 7);
	assert.equal(get("localsx"), 0);
	set(`global${"A".repeat(32)}Y`, 3);
	assert.equal(get(`GLOBAL${"a".repeat(32)}x`), 3);
	assert.equal(game.locals.size, 2);
});

test("NO_NEW_VARIABLES suppresses creation but accepts updates in enabled KAPUTZ", () => {
	const { set, get, game } = fixture({ noCreate: true, hasKaputz: true });
	set("kaputzflag", 7);
	assert.equal(game.kaputz.size, 0);
	game.kaputz.create("flag", 0);
	set("KAPUTZflag", 7);
	assert.equal(get("kaputzflag"), 7);
	assert.equal(fixture().get("kaputzflag"), null);
});

test("packed comparisons are signed, literal pairs unsigned and increments wrap", () => {
	const { set, get, check, call } = fixture();
	set("globala", -1);
	set("globalb", 1);
	assert.equal(check("globallt", "globala", 0), true);
	assert.equal(check("globalltglobal", "globala", 0, "globalb"), true);
	assert.equal(check("globalslt", "a", 0, "b"), false);
	call("incrementglobal", "globala", 1);
	assert.equal(get("globala"), 0);
	call("incrementglobal", "localsflag", -1);
	assert.equal(get("localsflag"), 0xffffffff);
});

test("the once latch writes before reading its destination and cannot roll back", () => {
	const { set, get, call } = fixture();
	for (let i = 0; i < 2; i++) call("incrementglobalonce", "localsgate", 2, "localsgate");
	assert.equal(get("localsgate"), 3);
	set("localsgate", 0);
	call("incrementglobalonce", "localsgate", 2, "ar9999b");
	assert.equal(get("localsgate"), 1);
	for (let i = 0; i < 2; i++) call("incrementglobalonce", "ar9999gate", 2, "localsb");
	assert.equal(get("localsb"), 4);
});

test("point words truncate both coordinates to unsigned halves", () => {
	const { sender, variables, get } = fixture();
	variables.setPointVariable(sender, "globalp", new Point(-1, 65538), "");
	assert.equal(get("globalp"), 0x0002ffff);
	const p = variables.checkPointVariable(sender, "globalp", "");
	assert.deepEqual([p.x, p.y], [65535, 2]);
});
