// SPDX-License-Identifier: GPL-2.0-or-later
// r2299 (MECH-2, MECH-3): a picked lock and a removed trap share
// gamedata->GetXPBonus(XP_LOCKPICK|XP_DISARM, GetXPLevel(1)) with SX_DIVIDE
// (Highlightable.cpp TryPickLock/TryDisarm), and containers reach displaymsg like every
// Highlightable. The map services lacked getXPBonus/resetTargetMode (0 XP for every lock and
// trap), and Map.addContainer built a bag without displaymsg (container messages dropped).
import assert from "node:assert/strict";
import test from "node:test";

const ENABLED = process.env.GRB_TEST_EE === "1";
const skip = ENABLED ? false : "set GRB_TEST_EE=1 to check against BG2:EE data";
const GAME = decodeURIComponent(
	new URL("../../../_blobs_/Baldur's Gate II Enhanced Edition", import.meta.url).pathname,
);

test("picking a door lock and disarming a container trap share the XPBONUS reward", {
	skip,
}, async () => {
	const { NodeFilesystem } = await import("@gemrb-js/platform-node/filesystem");
	const { nodeCompression } = await import("@gemrb-js/platform-node/compression");
	const { bootEngine, IE, Point } = await import("../src/index.js");
	const errors = [];
	const quiet = () => {};
	const eng = await bootEngine({
		filesystem: new NodeFilesystem(GAME),
		compression: nodeCompression,
		config: { gamePath: GAME, gameType: "bg2ee" },
		logger: {
			warning: quiet,
			error: (owner, fmt, ...args) => errors.push(`[${owner}] ${fmt} ${args.join(" ")}`),
			message: quiet,
			debug: quiet,
			once: quiet,
			getLevel: () => 0,
		},
		getMilliseconds: () => 0,
	});
	eng.clearNextScript();
	await eng.loadCampaignTemplate();
	await eng.cache.prefetchArea("AR0602");
	const map = eng.game.getMap("AR0602", true);
	const thief = eng.createPartyMember({ classId: 4, level: 20, name: "T" });
	thief.BaseStats[IE.IE_LOCKPICKING] = 250;
	thief.BaseStats[IE.IE_TRAPS] = 250;
	thief.refreshEffectsNow();
	thief.setPos(new Point(3700, 2800), true);
	map.addActor(thief, true);
	eng.game.joinParty(thief, 1);
	assert.equal(eng.game.pcs.length, 1, "the thief is the whole party, so SX_DIVIDE gives it all");
	const level = thief.getXPLevel(1);
	const lockXP = eng.gameData.getXPBonus(0 /* XP_LOCKPICK */, level);
	const disarmXP = eng.gameData.getXPBonus(1 /* XP_DISARM */, level);
	assert.ok(lockXP > 0 && disarmXP > 0, "XPBONUS.2DA has PICK_LOCK and DISARM_TRAP rows");

	// a door lock (doors copy the map services)
	const door = map.tileMap.getDoors()[0];
	door.LockDifficulty = 50;
	door.setDoorLocked(true, false);
	let xp = thief.BaseStats[IE.IE_XP];
	door.tryPickLock(thief);
	assert.equal(door.Flags & 2, 0, "the lock is picked");
	assert.equal(thief.BaseStats[IE.IE_XP] - xp, lockXP, "PICK_LOCK XP is shared");

	// a container trap (containers are built by Map.addContainer)
	const box = map.tileMap.getContainers().find((c) => c.Trapped) ?? map.tileMap.getContainers()[0];
	box.Trapped = 1;
	box.TrapDetected = 1;
	box.TrapRemovalDiff = 0;
	xp = thief.BaseStats[IE.IE_XP];
	box.tryDisarm(thief);
	assert.equal(box.Trapped, 0, "the trap is removed");
	assert.equal(thief.BaseStats[IE.IE_XP] - xp, disarmXP, "DISARM_TRAP XP is shared");
	assert.deepEqual(
		errors.filter((e) => e.includes("Missing displaymsg")),
		[],
		"the container's disarm message reaches displaymsg",
	);
});
