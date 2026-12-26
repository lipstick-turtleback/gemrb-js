// SPDX-License-Identifier: GPL-2.0-or-later
import assert from "node:assert/strict";
import test from "node:test";

for (const [edition, install, env] of [
	["classic", "bg2-demo/game", "GRB_TEST_DATA"],
	["EE", "Baldur's Gate II Enhanced Edition", "GRB_TEST_EE"],
]) {
	test(`BG2 ${edition} proficiency allocation spends/refunds points and saves`, {
		skip: process.env[env] !== "1" && `set ${env}=1 to use local game data`,
	}, async () => {
		const { bootEngine, setupProfsSelection } = await import("@gemrb-js/engine");
		const { NodeFilesystem } = await import("@gemrb-js/platform-node/filesystem");
		const { nodeCompression } = await import("@gemrb-js/platform-node/compression");
		const path = decodeURIComponent(
			new URL(`../../../_blobs_/${install}/`, import.meta.url).pathname,
		);
		const quiet = {
			warning() {},
			debug() {},
			message() {},
			error() {},
			once() {},
			getLevel: () => 0,
		};
		const eng = await bootEngine({
			filesystem: new NodeFilesystem(path),
			compression: nodeCompression,
			config: { gamePath: path },
			logger: quiet,
		});
		await eng.loadCampaignTemplate();
		const pc = eng.createPartyMember({ classId: 2, level: 7, name: "FIGHTER" });
		const sel = setupProfsSelection(pc, eng.gameData, "FIGHTER", 2);
		assert.ok(sel, "selection built");
		assert.ok(sel.rows.length > 0, "weapon rows present");
		assert.equal(sel.pointsLeft, 2);
		// find a row the fighter can raise (max > current)
		const idx = sel.rows.findIndex((r) => r.max > r.current);
		assert.ok(idx >= 0, "an allocatable weapon exists");
		const row = sel.rows[idx];
		const before = row.current;
		assert.equal(sel.increment(idx), true, "spend a point");
		assert.equal(row.current, before + 1);
		assert.equal(sel.pointsLeft, 1);
		assert.equal(sel.decrement(idx), true, "refund a point");
		assert.equal(row.current, before);
		assert.equal(sel.pointsLeft, 2);
		// spend two and save
		sel.increment(idx);
		sel.increment(idx);
		assert.equal(sel.pointsLeft, 0);
		assert.equal(sel.increment(idx), false, "no points left");
		sel.save(pc);
		assert.equal(pc.getStat(row.profID) & 0x07, before + 2, "proficiency stat written");
	});
}
