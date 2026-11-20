// Pins for calls that reached methods nothing defined (2026-11-20 truthfulness sweep):
// each assertion here failed, or ran a silent no-op, before the fix.
// SPDX-License-Identifier: GPL-2.0-or-later

import assert from "node:assert/strict";
import test from "node:test";

import { ScriptableType } from "../src/core/Core.js";
import { Game } from "../src/core/Game.js";
import { Actor } from "../src/core/Scriptable/Actor.js";
import { Movable } from "../src/core/Scriptable/Movable.js";

test("ModifyDamage hands the hitting actor on (Actor.cpp:7731 Scriptable::As<Actor>)", () => {
	const victim = new Actor({});
	const hitter = new Actor({});
	assert.equal(hitter.Type, ScriptableType.ST_ACTOR);
	let seen;
	victim.handleDamageTypeMods = (_type, attacker, damage) => {
		seen = attacker;
		return { damage, resisted: 0 };
	};
	victim.modifyDamage(hitter, 10, 0);
	assert.equal(seen, hitter, "was always null: no isActor() method existed");
	victim.modifyDamage({ Type: ScriptableType.ST_DOOR }, 10, 0);
	assert.equal(seen, null, "a non-actor hitter is no attacker");
});

test("GetRandomWalkCounter (Movable.h:178) feeds Map's return-home pass", () => {
	const m = new Movable(ScriptableType.ST_ACTOR, {});
	assert.equal(m.getRandomWalkCounter(), 0);
	m.randomWalkCounter = 3;
	assert.equal(m.getRandomWalkCounter(), 3);
});

test("HasSpecialDeathReaction reads death.2da by reacting row and dead column (Game.cpp:1330–1336)", () => {
	const table = {
		defaultValue: "0",
		rowIndex: (n) => ["IMOEN"].indexOf(n.toUpperCase()),
		columnIndex: (n) => ["MINSC", "JAHEIRA"].indexOf(n.toUpperCase()),
		queryField: (_r, c) => ["1", "0"][c],
	};
	const game = Object.create(Game.prototype);
	game.services = { gameData: { loadTable: () => table } };
	assert.equal(game.hasSpecialDeathReaction("Imoen", "Minsc"), true);
	assert.equal(game.hasSpecialDeathReaction("Imoen", "Jaheira"), false);
	assert.equal(game.hasSpecialDeathReaction("Aerie", "Minsc"), false, "no row → default '0'");
	game.services = { gameData: { loadTable: () => null } };
	assert.equal(game.hasSpecialDeathReaction("Imoen", "Minsc"), false);
});
