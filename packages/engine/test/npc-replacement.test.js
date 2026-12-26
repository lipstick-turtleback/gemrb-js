// SPDX-License-Identifier: GPL-2.0-or-later
// Game.cpp:99–115 (npclevel load) + 828–844/906–951 (PlacePersistents / CheckForReplacementActor)
import assert from "node:assert/strict";
import test from "node:test";
import { IE } from "@gemrb-js/formats/includes/ie_stats.js";
import { Game } from "../src/core/Game.js";
import { Table } from "../src/core/Table.js";

const levels = new Table("2DA V1.0\n****\nL2 L3 L4\nMINSC MINSC2 MINSC3 MINSC4\nJAHEI J2 J3 J4");

function fakeActor(name, area, level, extra = {}) {
	return {
		Modified: { [IE.IE_MC_FLAGS]: 0, [IE.IE_STATE_ID]: 0 },
		BaseStats: { [IE.IE_STATE_ID]: 0 },
		AreaName: area,
		Pos: { x: 5, y: 6 },
		TalkCount: 2,
		InteractCount: 3,
		getScriptName: () => name,
		getXPLevel: () => level,
		getCurrentArea() {
			return this.map ?? null;
		},
		getBase(stat) {
			return this.BaseStats[stat] ?? 0;
		},
		setPos(p) {
			this.Pos = p;
		},
		setStance() {},
		setOrientation() {},
		setPersistent() {},
		persistent: () => true,
		...extra,
	};
}

function setup(partyLevel, npcs) {
	const created = [];
	const game = new Game({
		loadTable: (n) => (n === "npclevel" ? levels : null),
		gameData: {
			// GameData::LoadCreature (GameData.cpp:60–105): a party slot of 0 adds an NPC.
			loadCreature(ref) {
				const a = fakeActor(ref, "", 1);
				created.push(a);
				return game.addNPC(a);
			},
		},
	});
	game.pcs.push(fakeActor("PC", "AR0", partyLevel));
	game.currentArea = "AR1";
	for (const n of npcs) game.npcs.push(n);
	const added = [];
	const map = {
		addActor(actor) {
			actor.AreaName = "AR1";
			actor.map = map;
			added.push(actor);
		},
	};
	return { game, map, added, created };
}

test("npclevel.2da rows load with the row name first", () => {
	const { game } = setup(1, []);
	assert.deepEqual(game.npclevels[0], ["MINSC", "MINSC2", "MINSC3", "MINSC4"]);
	assert.equal(game.npclevels.length, 2);
});

test("LoadMap placement swaps a low-level NPC for the npclevel row entry", () => {
	const minsc = fakeActor("Minsc", "AR1", 1);
	const other = fakeActor("Elsewhere", "AR9", 1);
	const { game, map, added } = setup(3, [minsc, other]);
	game.placePersistents(map, "AR1", true);
	assert.equal(game.npcs.includes(minsc), false, "original removed (DelNPC)");
	assert.equal(added.length, 1);
	const repl = added[0];
	assert.equal(repl.getScriptName(), "MINSC3", "party level 3 -> index level-1 of the row");
	assert.deepEqual(repl.Pos, minsc.Pos);
	assert.equal(repl.TalkCount, 2);
	assert.ok(game.npcs.includes(repl) && game.npcs.includes(other));
});

test("no replacement when re-attaching, in cutscenes, for veterans or dead NPCs", () => {
	const a = fakeActor("Minsc", "AR1", 1);
	const re = setup(3, [a]);
	re.game.placePersistents(re.map, "AR1", false);
	assert.equal(re.added[0], a);

	const cut = setup(3, [fakeActor("Minsc", "AR1", 1)]);
	cut.game.services.inCutSceneMode = () => true;
	cut.game.placePersistents(cut.map, "AR1", true);
	assert.equal(cut.added[0].getScriptName(), "Minsc");

	const vet = setup(3, [fakeActor("Minsc", "AR1", 3)]);
	vet.game.placePersistents(vet.map, "AR1", true);
	assert.equal(vet.added[0].getScriptName(), "Minsc");

	const dead = fakeActor("Minsc", "AR1", 1);
	dead.Modified[IE.IE_STATE_ID] = IE.STATE_DEAD;
	const d = setup(3, [dead]);
	d.game.placePersistents(d.map, "AR1", true);
	assert.equal(d.added[0], dead);
});
