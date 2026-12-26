// Synthetic pin for Game::ConsolidateParty (Game.cpp): renumber InParty to fill gaps
// left by removed members, then refresh effects / restore modal bardsong.
// SPDX-License-Identifier: GPL-2.0-or-later

import assert from "node:assert/strict";
import test from "node:test";

import { Game } from "../src/core/Game.js";

test("ConsolidateParty closes InParty gaps", () => {
	const mk = (n) => ({
		InParty: n,
		refreshEffects() {},
		PCStats: { QuickSpells: [""] },
		Modal: { State: 0 },
		setModalSpell() {},
	});
	const ctx = {
		pcs: [mk(1), mk(3), mk(4)],
		findPlayer(i) {
			return this.pcs.findIndex((p) => p.InParty === i);
		},
		services: { gameData: { getSpell: () => null } },
	};
	Game.prototype.consolidateParty.call(ctx);
	assert.deepEqual(
		ctx.pcs.map((p) => p.InParty),
		[1, 2, 3],
	);
});

test("ConsolidateParty: contiguous party unchanged", () => {
	const mk = (n) => ({
		InParty: n,
		refreshEffects() {},
		PCStats: { QuickSpells: [""] },
		Modal: { State: 0 },
		setModalSpell() {},
	});
	const ctx = {
		pcs: [mk(1), mk(2)],
		findPlayer(i) {
			return this.pcs.findIndex((p) => p.InParty === i);
		},
		services: { gameData: { getSpell: () => null } },
	};
	Game.prototype.consolidateParty.call(ctx);
	assert.deepEqual(
		ctx.pcs.map((p) => p.InParty),
		[1, 2],
	);
});

test("ConsolidateParty repairs duplicate and absent slots without reordering effect refreshes", () => {
	const refreshed = [];
	const pcs = [7, 0, 3, 3, 65535].map((InParty, id) => ({
		InParty,
		refreshEffects() {
			refreshed.push([id, this.InParty]);
		},
	}));
	const game = new Game();
	game.pcs = pcs;
	game.consolidateParty();
	assert.deepEqual(refreshed, [
		[0, 3],
		[1, 5],
		[2, 1],
		[3, 2],
		[4, 4],
	]);
	assert.deepEqual(
		[1, 2, 3, 4, 5].map((slot) => game.findPlayer(slot)),
		[2, 3, 0, 4, 1],
	);
});

test("ConsolidateParty restores a song as the modal spell, else clears it (Game.cpp:319–331)", () => {
	const modal = [];
	const mk = (n, song) => ({
		InParty: n,
		refreshEffects() {},
		PCStats: { QuickSpells: [song] },
		Modal: { State: 3 },
		setModalSpell: (state, name) => modal.push([n, state, name]),
	});
	const spells = { BARDSONG: { SpellType: 5, Name: "BARDSONG" }, SPWI112: { SpellType: 1 } };
	const ctx = {
		pcs: [mk(1, "BARDSONG"), mk(2, "SPWI112"), mk(3, "")],
		findPlayer(i) {
			return this.pcs.findIndex((p) => p.InParty === i);
		},
		services: { gameData: { getSpell: (ref) => spells[ref] ?? null } },
	};
	Game.prototype.consolidateParty.call(ctx);
	assert.deepEqual(modal, [
		[1, 3, "BARDSONG"],
		[2, 3, ""],
		[3, 3, ""],
	]);
});

test("InitActorPos (Game.cpp:393–431) reads START by play mode, STARTPOS by slot and STARTARE", async () => {
	const { Table } = await import("../src/core/Table.js");
	const { Point } = await import("@gemrb-js/formats/core/Region.js");
	const tables = {
		start: new Table(
			"2DA V1.0\n*\nXPOS YPOS AREA ROT\nNORMAL X1 Y1 A1 R1\nTUTORIAL X2 Y2 A2 R2\nEXPANSION X3 Y3 A3 R3\n",
		),
		startpos: new Table(
			"2DA V1.0\n0\nP1 P2\nX1 10 11\nY1 20 21\nR1 2 3\nX3 30 31\nY3 40 41\nR3 17 5\n",
		),
		startare: new Table("2DA V1.0\n*\nAREA\nA1 AR0602\nA3 AR4000\n"),
	};
	let playMode = 0;
	const make = (slot) => {
		const actor = {
			InParty: slot,
			Destination: new Point(),
			setPos(p) {
				this.Pos = new Point(p.x, p.y);
			},
			setOrientation(o) {
				this.orient = o;
			},
		};
		return actor;
	};
	const ctx = {
		currentArea: "CURRENT",
		services: {
			gameData: { loadTable: (ref) => tables[ref] ?? null },
			getDictionary: (name, def) => (name === "PlayMode" ? playMode : def),
		},
	};
	const a = make(2);
	Game.prototype.initActorPos.call(ctx, a);
	assert.deepEqual([a.Pos.x, a.Pos.y, a.orient, a.AreaName], [11, 21, 3, "AR0602"]);
	assert.deepEqual(a.HomeLocation, a.Pos);
	playMode = 2; // expansion
	const b = make(1);
	Game.prototype.initActorPos.call(ctx, b);
	assert.deepEqual(
		[b.Pos.x, b.Pos.y, b.orient, b.AreaName],
		[30, 40, 1, "AR4000"],
		"ROT clamps to 0–15",
	);
	playMode = -1; // pregenerate leftovers: unsigned, so NORMAL
	const c = make(1);
	Game.prototype.initActorPos.call(ctx, c);
	assert.deepEqual([c.Pos.x, c.Pos.y, c.AreaName], [10, 20, "AR0602"]);
	tables.startare = null;
	playMode = 0;
	const d = make(1);
	Game.prototype.initActorPos.call(ctx, d);
	assert.equal(d.AreaName, "CURRENT", "no STARTARE keeps the current area");
});
