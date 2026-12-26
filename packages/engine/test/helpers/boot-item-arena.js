// SPDX-License-Identifier: GPL-2.0-or-later

import { composeAreaView } from "@gemrb-js/engine";
import { gameFolder } from "@gemrb-js/test-kit/game-folder";
import { bootEngine } from "../../src/boot.js";
import { setUpdateScripts } from "../../src/core/Interface.js";

export const quiet = {
	warning() {},
	debug() {},
	message() {},
	error() {},
	once() {},
	getLevel: () => 0,
};
export const ENABLED = process.env.GRB_TEST_DATA === "1";
export const GAME = gameFolder("bg2-demo/game/");

export async function bootItemArena() {
	const { NodeFilesystem } = await import("@gemrb-js/platform-node/filesystem");
	const { nodeCompression } = await import("@gemrb-js/platform-node/compression");
	let clock = 0;
	const eng = await bootEngine({
		filesystem: new NodeFilesystem(GAME),
		compression: nodeCompression,
		config: { gamePath: GAME },
		logger: quiet,
		getMilliseconds: () => clock,
	});
	setUpdateScripts(true); // r2330: this harness drives GlobalTimer::Update outside GameLoop (Interface.cpp:1898–1900)
	const area = await composeAreaView({ scheduler: eng.scheduler, name: "AR0602", logger: quiet });
	eng.cache.setSearchmap("AR0602", area.searchmap);
	await eng.cache.prefetchArea("AR0602");
	const map = eng.game.getMap("AR0602", true);
	map.actors.length = 0;
	map.Scripts.fill(null);
	const pump = (ticks) => {
		for (let t = 0; t < ticks; t++) {
			clock += 66;
			eng.game.updateScripts();
			eng.timer.update();
		}
	};
	return { eng, map, pump };
}
