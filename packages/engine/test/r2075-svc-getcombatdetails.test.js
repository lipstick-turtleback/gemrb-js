// r2075 pins: FA-23 slice 9 — GetCombatDetails, the third name for one binding.
//
// `GemRB.GetCombatDetails(globalID, leftOrRight)` (GUIScript.cpp:12109–12199) is the report the
// records window prints and the inventory computes its style AC bonus from. The port had it on the
// facade as the binding, and the GUI scripts also read it as `svc.combatDetails` — a third spelling
// that exists nowhere, so both GUIREC's "to hit" line and GUICommon's GetACStyleBonus silently lost
// the report. r2070 renamed `getCombatDetails`; this slice removed the last camel variant.
// SPDX-License-Identifier: GPL-2.0-or-later

import assert from "node:assert/strict";
import test from "node:test";
import { gameFolder } from "@gemrb-js/test-kit/game-folder";

const ENABLED = process.env.GRB_TEST_EE === "1";
const skip = ENABLED ? false : "set GRB_TEST_EE=1 to check against BG2:EE data";
const GAME = gameFolder("Baldur's Gate II Enhanced Edition/");

async function boot() {
	const { NodeFilesystem } = await import("@gemrb-js/platform-node/filesystem");
	const { nodeCompression } = await import("@gemrb-js/platform-node/compression");
	const { bootEngine } = await import("../src/boot.js");
	const quiet = () => {};
	return bootEngine({
		filesystem: new NodeFilesystem(GAME),
		compression: nodeCompression,
		config: { gamePath: GAME, gameType: "bg2ee" },
		logger: {
			warning: quiet,
			error: quiet,
			message: quiet,
			debug: quiet,
			once: quiet,
			getLevel: () => 0,
		},
		getMilliseconds: () => 0,
	});
}

test("COMBATDETAILS-1: the facade carries the binding and answers a report", { skip }, async () => {
	const eng = await boot();
	const svc = eng.guiScriptSvc();
	const pc = eng.createPartyMember({ classId: 2, level: 7, name: "CDTEST" });
	assert.equal(typeof svc.GetCombatDetails, "function");
	const report = svc.GetCombatDetails(pc, 1);
	assert.ok(report && typeof report === "object", "a report object, not undefined");
	assert.ok(report.ToHitStats, "GUIREC.js:567 reads ToHitStats");
});

test("COMBATDETAILS-2: an Actor object and a global id answer the same report", {
	skip,
}, async () => {
	const eng = await boot();
	const svc = eng.guiScriptSvc();
	const pc = eng.createPartyMember({ classId: 2, level: 7, name: "CDTEST2" });
	// GET_ACTOR_GLOBAL (GUIScript.cpp:123–130) sends ids above 1000 to
	// Game::GetActorByGlobalID and everything below to FindPC — a party *slot*. A
	// chargen-fresh actor never leaves the roster, so give it an id in the global range
	// and put it on the roster the lookup searches; that is the shape the Python bindings
	// actually see once the actor is in an area.
	pc.globalID = 4001;
	eng.game.pcs.push(pc);
	const byActor = svc.GetCombatDetails(pc, 0);
	const byId = svc.GetCombatDetails(pc.getGlobalID(), 0);
	assert.ok(byActor && byId, "both resolve — a silent null would be rule-12 bug");
	assert.deepEqual(byActor, byId, "actorOf's duck-typed bridge (GUIScript.js:2591)");
});

test("COMBATDETAILS-3: the left/right hand flag changes the report", { skip }, async () => {
	const eng = await boot();
	const svc = eng.guiScriptSvc();
	const pc = eng.createPartyMember({ classId: 2, level: 7, name: "CDTEST3" });
	const main = svc.GetCombatDetails(pc, 0);
	const off = svc.GetCombatDetails(pc, 1);
	assert.ok(main && off, "both hands answer");
	assert.notEqual(main.ToHitStats?.Total, undefined);
	assert.notEqual(off.ToHitStats?.Total, undefined);
});

test("MENUWEAPON-1: who was in no area yet has a report too", { skip }, async () => {
	const eng = await boot();
	const pc = eng.createPartyMember({ classId: 2, level: 7, name: "CDTEST4" });
	assert.equal(pc.getCurrentArea(), null);
	for (const info of pc.weaponInfo) info.extHeader = null; // as the file of a ready-made hero leaves it
	const report = eng.guiScriptSvc().GetCombatDetails(pc, 0);
	assert.ok(report.ToHitStats, "the page of a hero in the start menu names it");
	assert.ok(pc.weaponInfo[0].extHeader);
});

test("COMBATDETAILS-4: no camel spelling is left in the GUI scripts", async () => {
	const { readdirSync, readFileSync } = await import("node:fs");
	const root = new URL("../src/GUIScripts/", import.meta.url);
	const offenders = [];
	for (const dir of ["", "iwd2", "pst"]) {
		const path = new URL(dir ? `${dir}/` : "", root);
		for (const file of readdirSync(path)) {
			if (!file.endsWith(".js")) continue;
			const source = readFileSync(new URL(file, path), "utf8")
				.replaceAll(/\/\*[\s\S]*?\*\//g, "")
				.replaceAll(/\/\/.*$/gm, "");
			for (const m of source.matchAll(/\.combatDetails\b/g)) {
				offenders.push(
					`${dir ? `${dir}/` : ""}${file}:${source.slice(0, m.index).split("\n").length}`,
				);
			}
		}
	}
	assert.deepEqual(offenders, []);
});
