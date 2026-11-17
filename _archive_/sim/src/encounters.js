// Random travel encounters (TRAVEL-02): an overland journey can be interrupted
// by a hostile ambush. GemRB loads an authored encounter area; the demo ships
// none, so the sim spawns a small synthetic hostile group near the party and
// gives it a lightweight monster AI (acquire + attack the nearest party member).
// SPDX-License-Identifier: GPL-2.0-or-later

import { FIST } from "./combat.js";
import { EA, TYPE } from "./constants.js";
import { Movable } from "./movable.js";
import { Scriptable } from "./scriptable.js";
import { STAT, StatTable } from "./stats.js";

/** Spawn `count` hostile creatures around the party leader. Returns the actors. */
export function spawnAmbush(game, map, count = 2) {
	const leader = game.party?.find((a) => a.pos && !a.dead);
	if (!leader || !map) return [];
	const spawned = [];
	for (let i = 0; i < count; i++) {
		const a = new Scriptable({ type: TYPE.ACTOR, scriptName: `AMBUSH${i}` });
		a.stats = new StatTable();
		a.stats.seedBase(STAT.VISUALRANGE, 28);
		a.stats.seedBase(STAT.APR, 2);
		a.hp = a.hpMax = 12;
		a.allegiance = EA.EVILCUTOFF + 1; // hostile
		a.ac = 6;
		a.thac0 = 15;
		a.numAttacks = 1;
		a.weapon = { ...FIST };
		a.monsterAi = true;
		const ang = (i / count) * Math.PI * 2;
		a.pos = { x: leader.pos.x + Math.cos(ang) * 60, y: leader.pos.y + Math.sin(ang) * 60 };
		a.movable = new Movable({ actor: a, map });
		map.addActor(a, game);
		spawned.push(a);
	}
	return spawned;
}

/** Lightweight monster AI: an idle ambush creature attacks the nearest living
 * party member in visual range. Runs from the map script pass. */
export function monsterAiTick(a, game) {
	if (!a.monsterAi || a.dead || a.currentAction || a.actionQueue?.length) return;
	let best = null;
	let bestD = Infinity;
	for (const p of game.party ?? []) {
		if (!p.pos || p.dead || p.map !== a.map) continue;
		const d = Math.hypot(p.pos.x - a.pos.x, p.pos.y - a.pos.y);
		if (d < bestD) {
			bestD = d;
			best = p;
		}
	}
	if (!best || bestD > 28 * 16) return; // visual range (feet → px approx)
	a.queueActions(
		[
			{
				id: 3,
				name: "attack",
				int0: 0,
				int1: 0,
				int2: 0,
				str0: "",
				str1: "",
				object: { fields: [best.globalId, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0], name: "" },
			},
		],
		game,
	);
}
