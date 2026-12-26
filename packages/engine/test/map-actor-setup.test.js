// SPDX-License-Identifier: GPL-2.0-or-later
// Map::InitActors (Map.cpp:1718) / JumpActors (Map.cpp:2001) / SelectActors (Map.cpp:2015).

import assert from "node:assert/strict";
import test from "node:test";
import { Point } from "@gemrb-js/formats/core/Region.js";
import { IE } from "@gemrb-js/formats/includes/ie_stats.js";
import { SELECT_QUIET } from "../src/core/Game.js";
import { AreaMap } from "../src/core/Map.js";
import { DNJ } from "../src/core/Scriptable/Actor.js";

const actor = (stats = {}) => ({
	Modified: { ...stats },
	Pos: new Point(10, 10),
	base: {},
	getStat(s) {
		return this.Modified[s] ?? 0;
	},
	setBase(s, v) {
		this.base[s] = v;
	},
	impedeBumping() {
		this.impeded = true;
	},
});

test("InitActors sets the map back to front and marks each actor visited", () => {
	const order = [];
	const added = { setMap: () => order.push("late") };
	const ctx = {
		services: {},
		actors: [],
		markVisited: (a) => order.push(`visited ${a.name}`),
	};
	for (const name of ["a", "b"]) {
		ctx.actors.push({
			name,
			setMap(map) {
				order.push(`set ${name}`);
				assert.equal(map, ctx);
				if (name === "b") ctx.actors.push(added); // effects may add actors
			},
		});
	}
	AreaMap.prototype.initActors.call(ctx);
	assert.deepEqual(order, ["set b", "visited b", "set a", "visited a"]);
	order.length = 0;
	AreaMap.prototype.initActors.call({ ...ctx, services: { useAsLibrary: true } });
	assert.deepEqual(order, [], "UseAsLibrary skips the setup");
});

test("JumpActors settles DNJ_JUMP actors unless they are birds, then clears the flag", () => {
	const jumper = actor({ [IE.IE_DONOTJUMP]: DNJ.JUMP });
	const bird = actor({ [IE.IE_DONOTJUMP]: DNJ.JUMP | DNJ.FIT });
	const still = actor({ [IE.IE_DONOTJUMP]: 0 });
	const cleared = [];
	const adjusted = [];
	const ctx = {
		actors: [jumper, bird, still],
		clearSearchMapFor: (a) => cleared.push(a),
		adjustPositionNavmap: (pos) => adjusted.push(pos),
	};
	AreaMap.prototype.jumpActors.call(ctx, true);
	assert.deepEqual(cleared, [jumper]);
	assert.deepEqual(adjusted, [jumper.Pos]);
	assert.equal(jumper.impeded, true);
	assert.equal(bird.impeded, undefined);
	assert.deepEqual([jumper.base[IE.IE_DONOTJUMP], bird.base[IE.IE_DONOTJUMP]], [0, 0]);
	assert.equal(still.base[IE.IE_DONOTJUMP], undefined, "no DNJ_JUMP: untouched");
	cleared.length = 0;
	AreaMap.prototype.jumpActors.call(
		{ ...ctx, actors: [actor({ [IE.IE_DONOTJUMP]: DNJ.JUMP })] },
		false,
	);
	assert.deepEqual(cleared, [], "jump=false only clears the flag");
});

test("SelectActors quietly selects every controllable actor", () => {
	const selected = [];
	const pc = actor({ [IE.IE_EA]: IE.EA_PC });
	const enemy = actor({ [IE.IE_EA]: IE.EA_ENEMY });
	AreaMap.prototype.selectActors.call({
		actors: [pc, enemy],
		services: { game: { selectActor: (...args) => selected.push(args) } },
	});
	assert.deepEqual(selected, [[pc, true, SELECT_QUIET]]);
});
