// r2333 — "HP Over Head" reaches Actor::UpdateActorState (Actor.cpp:7905–7911); the actor bag
// never carried the dictionary seam the port read (audit-engine-bags-2026-12-12 BAG-1).
// SPDX-License-Identifier: GPL-2.0-or-later

import assert from "node:assert/strict";
import test from "node:test";
import { getDictionary } from "../src/core/Interface.js";
import { bootItemArena, ENABLED } from "./helpers/boot-item-arena.js";

const skip = ENABLED ? false : "set GRB_TEST_DATA=1 to check against BG2 demo data";

test("HP Over Head: the option shows a PC's hit points on the half-round tick (real disc)", {
	skip,
}, async () => {
	const { eng, map } = await bootItemArena();
	const pc = eng.createPartyMember({ classId: 2, level: 3, animId: 0x6000, hp: 20, name: "F" });
	pc.setPos({ x: 3600, y: 2878 }, true);
	map.addActor(pc, true);
	eng.game.joinParty(pc);
	assert.ok(pc.persistent(), "a party member is persistent");
	const shown = [];
	pc.displayHeadHPRatio = () => shown.push(eng.game.gameTime);
	const halfRound = Math.floor(pc.svc().getTime().round_size / 2); // core->Time.round_size / 2
	eng.game.gameTime = halfRound * 7;
	getDictionary().set("HP Over Head", 0);
	pc.updateActorState();
	assert.deepEqual(shown, [], "option off: nothing");
	getDictionary().set("HP Over Head", 1);
	pc.updateActorState();
	assert.deepEqual(shown, [halfRound * 7], "option on: shown on the half-round tick");
	eng.game.gameTime += 1;
	pc.updateActorState();
	assert.equal(shown.length, 1, "not between half-round ticks");
	getDictionary().set("HP Over Head", 0);
});
