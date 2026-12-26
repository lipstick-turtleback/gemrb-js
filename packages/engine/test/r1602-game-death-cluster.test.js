// SPDX-License-Identifier: GPL-2.0-or-later
// r1602 — Game death/game-over cluster, audited 1:1 this round and pinned:
//   - EveryoneDead (Game.cpp:1544–1573): empty PCs → true; ProtagonistMode::No
//     → PST-only RespawnNameless side effect, always false; ::Yes → PCs[0]
//     STATE_NOSAVE or IF_JUSTDIED; ::Team → every PC STATE_NOSAVE.
//   - PartyMemberDied (Game.cpp:1339–1376): random-offset scan skipping
//     self/dead/exportable/other-area PCs, special death reaction (death.2da)
//     wins over the first fallback candidate, ReactToDeath wait is only set
//     when the new counter exceeds the current wait.
//   - ShouldChangeSong (Game.cpp:1576–1596): combat → true, music playing →
//     false, else silent for round_size ticks then true and reset.

import assert from "node:assert/strict";
import test from "node:test";
import { GFFlags } from "@gemrb-js/formats/core/globals.js";
import { seedInstance } from "@gemrb-js/formats/core/RNG.js";
import { ProtagonistMode } from "../src/core/Game.js";
import { IF } from "../src/core/Scriptable/Scriptable.js";
import { Game, IE } from "../src/index.js";

const mkGame = ({ features = [] } = {}) => {
	const g = new Game({});
	g.svc = () => ({ hasFeature: (f) => features.includes(f) });
	return g;
};

const mkPC = ({
	state = 0,
	mc = 0,
	internalFlags = 0,
	area = null,
	name = "",
	reactLen = 0,
	wait = 0,
} = {}) => {
	const pc = {
		getStat: (s) => (s === IE.IE_STATE_ID ? state : s === IE.IE_MC_FLAGS ? mc : 0),
		getInternalFlag: () => internalFlags,
		getCurrentArea: () => area,
		getScriptName: () => name,
		reactToDeath: () => reactLen,
		getWait: () => wait,
		setWait: (v) => {
			wait = v;
		},
	};
	return pc;
};

test("r1602 EveryoneDead: empty party means dead; No mode respawns nameless (PST only) and returns false (Game.cpp:1546–1556)", () => {
	const g = mkGame();
	assert.equal(g.everyoneDead(), true, "no PCs → true");

	g.protagonistMode = ProtagonistMode.No;
	let respawned = 0;
	const area = { INISpawn: { respawnNameless: () => respawned++ } };
	g.pcs = [mkPC({ state: 0, area })];
	g.getCurrentArea = () => area;
	assert.equal(g.everyoneDead(), false, "No mode always returns false");
	assert.equal(respawned, 0, "no PST_STATE_FLAGS → no respawn");

	const g2 = mkGame({ features: [GFFlags.PST_STATE_FLAGS] });
	g2.protagonistMode = ProtagonistMode.No;
	g2.pcs = [mkPC({ state: IE.STATE_NOSAVE, area })];
	g2.getCurrentArea = () => area;
	assert.equal(g2.everyoneDead(), false);
	assert.equal(respawned, 1, "NOSAVE nameless + PST → RespawnNameless called");
});

test("r1602 EveryoneDead: Yes mode checks PCs[0] NOSAVE/JUSTDIED; Team mode requires all dead (Game.cpp:1558–1573)", () => {
	const g = mkGame();
	g.protagonistMode = ProtagonistMode.Yes;
	g.pcs = [mkPC({ state: 0 })];
	assert.equal(g.everyoneDead(), false);
	g.pcs = [mkPC({ state: IE.STATE_NOSAVE })];
	assert.equal(g.everyoneDead(), true, "STATE_NOSAVE protagonist → true");
	g.pcs = [mkPC({ internalFlags: IF.JUSTDIED })];
	assert.equal(g.everyoneDead(), true, "IF_JUSTDIED protagonist → true");

	g.protagonistMode = ProtagonistMode.Team;
	g.pcs = [mkPC({ state: IE.STATE_NOSAVE }), mkPC({ state: IE.STATE_DEAD })];
	assert.equal(g.everyoneDead(), true, "all NOSAVE → true (STATE_DEAD ⊂ NOSAVE)");
	g.pcs = [mkPC({ state: IE.STATE_NOSAVE }), mkPC({ state: 0 })];
	assert.equal(g.everyoneDead(), false, "one alive → false");
});

test("r1602 PartyMemberDied: scan skips self/dead/exportable/other-area; special reaction wins; wait only raised (Game.cpp:1600–1637)", () => {
	seedInstance(1602); // deterministic scan offset
	const g = mkGame();
	const area = {};
	const dead = mkPC({ state: IE.STATE_NOSAVE, area, name: "DEAD" });
	const alive = mkPC({ area, name: "ALIVE", reactLen: 200 }); // counter = floor(15*200/1000) = 3
	const exportable = mkPC({ mc: IE.MC_EXPORTABLE, area, name: "GEN" });
	const otherArea = mkPC({ area: {}, name: "AWAY" });
	const special = mkPC({ area, name: "SPEC", reactLen: 400 }); // counter = 6
	g.pcs = [dead, alive, exportable, otherArea, special];
	const scanOrder = [];
	for (const pc of g.pcs) {
		const orig = pc.getScriptName;
		pc.getScriptName = () => {
			scanOrder.push(orig());
			return orig();
		};
	}
	g.hasSpecialDeathReaction = (reactor, deadName) => reactor === "SPEC" && deadName === "DEAD";
	g.partyMemberDied(dead);
	assert.ok(
		scanOrder.indexOf("ALIVE") < scanOrder.indexOf("SPEC"),
		"seeded offset scans the fallback first",
	);
	// the special-reaction PC must win over the first fallback candidate,
	// regardless of the random scan offset (the scan covers all PCs)
	assert.equal(special.getWait(), 6, "special candidate reacted, wait = 15*400/1000");
	assert.equal(alive.getWait(), 0, "fallback candidate never set a wait");

	// the dying actor itself is skipped even while "alive" (self-check precedes
	// the STATE_DEAD check, Game.cpp:1611–1615): with no other candidate, no react
	const g1b = mkGame();
	const lone = mkPC({ state: 0, area, name: "LONE", reactLen: 999 });
	g1b.pcs = [lone, exportable, otherArea];
	g1b.hasSpecialDeathReaction = () => false;
	g1b.partyMemberDied(lone);
	assert.equal(lone.getWait(), 0, "self is never the reaction candidate");

	// wait is only raised, never lowered (Game.cpp:1633–1635)
	const g2 = mkGame();
	const dead2 = mkPC({ state: IE.STATE_NOSAVE, area, name: "D" });
	const stubborn = mkPC({ area, name: "S", reactLen: 200, wait: 10 });
	g2.pcs = [dead2, stubborn];
	g2.hasSpecialDeathReaction = () => false;
	g2.partyMemberDied(dead2);
	assert.equal(stubborn.getWait(), 10, "counter 3 < wait 10 → wait untouched");
});

test("r1602 ShouldChangeSong: combat/music/silent-ticks laws (Game.cpp:1576–1596)", () => {
	const g = mkGame();
	g.time = { round_size: 6, defaultTicksPerSec: 15 };
	assert.equal(g.shouldChangeSong(true), true, "combat change always true");
	g.services.getMusicMgr = () => ({ isPlaying: () => true });
	assert.equal(g.shouldChangeSong(false), false, "music playing → false");
	g.services.getMusicMgr = () => ({ isPlaying: () => false });
	for (let i = 0; i < 5; i++)
		assert.equal(g.shouldChangeSong(false), false, `tick ${i + 1} < round_size`);
	assert.equal(g.shouldChangeSong(false), true, "6th silent tick reaches round_size → true");
	assert.equal(g.silentTicks, 0, "counter reset after firing");
	assert.equal(g.shouldChangeSong(false), false, "counter restarted");
});
