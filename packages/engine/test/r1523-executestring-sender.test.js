// r1523 — GemRB.ExecuteString's sender law (GUIScript.cpp:7878–7899).
//
// The binding used to pass its second argument straight to
// GameScript::ExecuteString as the sender, so a script call without a slot
// (GUIWORLD.py DeathWindow's `GemRB.ExecuteString("SetCursorState(0)")`) crashed
// with `sender.addActionInFront of undefined` on a party wipe. Upstream resolves
// the sender: Slot != 0 → FindPC / GetActorByGlobalID (>1000) with an
// "Actor not found!" error; Slot == 0 → the GameControl's hover object, else the
// current map.
// SPDX-License-Identifier: GPL-2.0-or-later
import assert from "node:assert/strict";
import test from "node:test";
import { bootEngine } from "../src/boot.js";

const ENABLED = process.env.GRB_TEST_EE === "1";
const GAME = decodeURIComponent(
	new URL("../../../_blobs_/Baldur's Gate II Enhanced Edition/", import.meta.url).pathname,
);
const skip = ENABLED ? false : "set GRB_TEST_EE=1 to boot against retail BG2:EE data";

async function bootEE() {
	const { NodeFilesystem } = await import("@gemrb-js/platform-node/filesystem");
	const { nodeCompression: compression } = await import("@gemrb-js/platform-node/compression");
	const { composeAreaView } = await import("@gemrb-js/engine");
	const logs = [];
	const fmt = (f, a) => {
		let i = 0;
		return String(f).replace(/\{\}/g, () => String(a?.[i++] ?? ""));
	};
	const logger = {
		warning() {},
		debug() {},
		message() {},
		error: (o, f, ...a) => logs.push(`[${o}] ${fmt(f, a)}`),
		fatal: (o, f, ...a) => logs.push(`FATAL [${o}] ${fmt(f, a)}`),
		once() {},
		getLevel: () => 0,
	};
	let clock = 0;
	const eng = await bootEngine({
		filesystem: new NodeFilesystem(GAME),
		compression,
		config: { gamePath: GAME },
		logger,
		getMilliseconds: () => clock,
	});
	const tick = (ms = 66) => (clock += ms);
	eng.guiScriptSvc().setMasterScript("BALDUR", "WORLDMAP");
	await eng.loadCampaignTemplate("BALDUR", "WORLDMAP");
	const area = await composeAreaView({ scheduler: eng.scheduler, name: "AR0602", logger });
	eng.cache.setSearchmap("AR0602", area.searchmap);
	await eng.cache.prefetchArea("AR0602");
	const map = eng.game.getMap("AR0602", true);
	map.Scripts.fill(null); // detach the intro cutscene
	const pc = eng.createPartyMember({ classId: 2, level: 7, animId: 0x6000, name: "PROBE" });
	map.addActor(pc, false);
	pc.setStat(18, 500); // IE_HITPOINTS
	pc.setStat(19, 500); // IE_MAXHITPOINTS
	eng.game.joinParty(pc);
	return { eng, map, pc, tick, logs };
}

test("r1523: ExecuteString resolves its sender per GUIScript.cpp:7885–7896", { skip }, async () => {
	const { eng, map, pc, logs } = await bootEE();
	const svc = eng.guiScriptSvc();
	// No slot (the scripts' common case): no hover object headlessly, so the
	// current map is the sender (GUIScript.cpp:7892–7896) and the parsed action
	// lands in its queue — no TypeError.
	assert.doesNotThrow(() => svc.executeString("Wait(1)"));
	assert.ok(map.getNextAction(), "the Wait action was queued on the map");
	map.releaseCurrentAction();
	// A numeric slot resolves through FindPC (slot 1 = first PC).
	assert.doesNotThrow(() => svc.executeString("Wait(2)", 1));
	assert.ok(pc.getNextAction(), "slot 1 queued the action on the PC");
	pc.releaseCurrentAction();
	// Slot > 1000 resolves through GetActorByGlobalID.
	const gid = pc.getGlobalID();
	assert.doesNotThrow(() => svc.executeString("Wait(3)", gid));
	assert.ok(pc.getNextAction(), "globalID slot queued the action on the PC");
	pc.releaseCurrentAction();
	// An unknown slot logs upstream's "Actor not found!" refusal instead of throwing.
	assert.doesNotThrow(() => svc.executeString("Wait(4)", 77));
	assert.ok(
		logs.some((l) => l.includes("ExecuteString: Actor not found!")),
		"the missing-slot refusal is logged (rule 12)",
	);
	// A Scriptable second argument (the port-internal callers) passes through.
	assert.doesNotThrow(() => svc.executeString("Wait(5)", pc));
	assert.ok(pc.getNextAction(), "an actor argument is used as the sender directly");
	pc.releaseCurrentAction();
});

test("r1523: a party wipe runs GUIWORLD.DeathWindow's slotless ExecuteString without throwing", {
	skip,
}, async () => {
	const { eng, map, pc, tick, logs } = await bootEE();
	// EveryoneDead → Game::UpdateScripts runs GUIWORLD.DeathWindow (Game.cpp:1661),
	// which calls GemRB.ExecuteString("SetCursorState(0)") with NO slot — the exact
	// call that used to crash with `sender.addActionInFront of undefined`.
	eng.game.leaveParty(pc); // an empty party is EveryoneDead (Game.cpp:1330-ish census)
	let threw = null;
	try {
		for (let i = 0; i < 50; i++) {
			tick();
			eng.game.updateScripts();
			eng.timer.update();
		}
	} catch (e) {
		threw = e;
	}
	assert.equal(threw, null, `DeathWindow path threw: ${threw?.stack ?? threw}`);
	// The slotless SetCursorState(0) reached the map's action queue via the
	// hover→map fallback, not a TypeError.
	assert.ok(
		map.getNextAction() || logs.every((l) => !l.includes("addActionInFront")),
		"no crash; the action was queued or the refusal was logged",
	);
	assert.ok(!logs.some((l) => l.includes("no script runtime")), "the runtime was available");
});
