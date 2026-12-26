// SPDX-License-Identifier: GPL-2.0-or-later
// Window::Window (core/GUI/Window.cpp:18–29): every window defaults to
// DestroyOnClose, and — "default ingame windows to frameless" — also to
// Borderless while core->HasCurrentArea() (Interface.cpp:3604–3608) is true.
// The port only set DestroyOnClose, so authored in-game windows kept their frame
// (WindowManager.cpp drawFrame tests speak `!(flags & Borderless)`).
import assert from "node:assert/strict";
import path from "node:path";
import test from "node:test";
import {
	bootEngine,
	getGame,
	hasCurrentArea,
	Region,
	setGame,
	Window,
	WindowFlags,
	WindowManager,
} from "@gemrb-js/engine";

const AREA = { getScriptRef: () => "AR0602" };

test("Window defaults to Borderless only while a current area exists (Window.cpp:24–27)", () => {
	const manager = new WindowManager();
	try {
		setGame(null);
		const cold = new Window(new Region(0, 0, 10, 10), manager);
		assert.equal(cold.flags & WindowFlags.Borderless, 0, "no game → a framed window");
		assert.ok(cold.flags & WindowFlags.DestroyOnClose, "DestroyOnClose is unconditional");

		setGame({ getCurrentArea: () => null });
		assert.equal(hasCurrentArea(getGame()), false);
		const noArea = new Window(new Region(0, 0, 10, 10), manager);
		assert.equal(noArea.flags & WindowFlags.Borderless, 0, "no area yet → still framed");

		setGame({ getCurrentArea: () => AREA });
		assert.equal(hasCurrentArea(getGame()), true);
		const inGame = new Window(new Region(0, 0, 10, 10), manager);
		assert.ok(inGame.flags & WindowFlags.Borderless, "an area is loaded → frameless");
		assert.ok(inGame.flags & WindowFlags.DestroyOnClose, "the other default is kept");
	} finally {
		setGame(null);
	}
});

for (const [edition, install, env] of [
	["classic", "bg2-demo/game", "GRB_TEST_DATA"],
	["EE", "Baldur's Gate II Enhanced Edition", "GRB_TEST_EE"],
]) {
	test(`BG2 ${edition} boot makes the in-game windows frameless once the area loads`, {
		skip: process.env[env] !== "1" && `set ${env}=1 to use local game data`,
	}, async () => {
		const { NodeFilesystem } = await import("@gemrb-js/platform-node/filesystem");
		const { nodeCompression } = await import("@gemrb-js/platform-node/compression");
		const gamePath = decodeURIComponent(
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
			filesystem: new NodeFilesystem(path.normalize(gamePath)),
			compression: nodeCompression,
			config: { gamePath: path.normalize(gamePath) },
			logger: quiet,
		});
		await eng.loadCampaignTemplate();
		const manager = new WindowManager();
		// The HUD is loaded by Game.EnterGame before ChangeMap runs (Interface.cpp:868–874),
		// so those windows are created with no area and keep their frames.
		assert.equal(hasCurrentArea(getGame()), false);
		const hud = new Window(new Region(0, 0, 10, 10), manager);
		assert.equal(
			hud.flags & WindowFlags.Borderless,
			0,
			"the HUD window is authored, not frameless",
		);

		// Every window opened later (inventory, records, journal…) is frameless.
		const area = eng.game.getMap("AR0602", true);
		assert.equal(area?.getScriptRef?.(), "AR0602");
		assert.equal(hasCurrentArea(getGame()), true);
		const inGame = new Window(new Region(0, 0, 10, 10), manager);
		assert.ok(inGame.flags & WindowFlags.Borderless, "Game::GetCurrentArea gates the frame");
	});
}
