// r2073 pins: FA-23 slice 7 — GemRB.PlaySound's two arms, and the name the port invented.
//
// `GemRB.PlaySound` is ONE binding with two arms (GUIScript.cpp:3715–3790):
//   * an int first argument is a defsound.2da row  → `PlayDefaultSound(index, channel)`
//     (:3746–3750), the channel defaulting to GUI (:3743) and a channel *name*
//     resolved through AudioSettings::GetChannelByName (:3747–3749);
//   * anything else is a sound ResRef played with the ScreenAction preset (:3754–3773).
// The port exposed only the ResRef arm under this name and invented `svc.playDefaultSound`
// for the int arm — a name that existed nowhere, so the five upstream
// `GemRB.PlaySound(DEF_IDENTIFY / DEF_STOLEN / DEF_SOLD / DEF_DRUNK)` sites played nothing.
// SPDX-License-Identifier: GPL-2.0-or-later

import assert from "node:assert/strict";
import test from "node:test";
import { gameFolder } from "@gemrb-js/test-kit/game-folder";

const ENABLED = process.env.GRB_TEST_EE === "1";
const skip = ENABLED ? false : "set GRB_TEST_EE=1 to check against BG2:EE data";
const GAME = gameFolder("Baldur's Gate II Enhanced Edition/");

async function bootEngineWithData() {
	const { NodeFilesystem } = await import("@gemrb-js/platform-node/filesystem");
	const { nodeCompression: compression } = await import("@gemrb-js/platform-node/compression");
	const { bootEngine } = await import("../src/boot.js");
	const quiet = () => {};
	return bootEngine({
		filesystem: new NodeFilesystem(GAME),
		compression,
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

test("SOUND-1: an int is the defsound arm — PlayDefaultSound(index, GUI) (:3746–3750)", {
	skip,
}, async () => {
	const { getAudioPlayback } = await import("../src/core/Interface.js");
	const { SFXChannel } = await import("@gemrb-js/formats/core/Audio/AudioSettings.js");
	const eng = await bootEngineWithData();
	const playback = getAudioPlayback();
	assert.ok(playback, "a boot installs the audio playback");
	const calls = [];
	const original = playback.playDefaultSound.bind(playback);
	playback.playDefaultSound = (index, channel) => {
		calls.push([index, channel]);
		return null;
	};
	try {
		eng.guiScriptSvc().PlaySound(30); // DEF_IDENTIFY, InventoryCommon.py:979
		assert.deepEqual(calls, [[30, SFXChannel.GUI]], "the default channel is GUI (:3743)");
	} finally {
		playback.playDefaultSound = original;
	}
});

test("SOUND-2: a channel name resolves through GetChannelByName (:3747–3749)", {
	skip,
}, async () => {
	const { getAudioPlayback } = await import("../src/core/Interface.js");
	const eng = await bootEngineWithData();
	const playback = getAudioPlayback();
	const calls = [];
	const original = playback.playDefaultSound.bind(playback);
	playback.playDefaultSound = (index, channel) => {
		calls.push([index, channel]);
		return null;
	};
	try {
		eng.guiScriptSvc().PlaySound(12, "actions");
		assert.equal(calls.length, 1);
		assert.notEqual(calls[0][1], undefined, "the named channel reached PlayDefaultSound");
		assert.equal(calls[0][0], 12);
	} finally {
		playback.playDefaultSound = original;
	}
});

test("SOUND-3: a ResRef is the other arm — the host's audio seam gets the string", {
	skip,
}, async () => {
	const eng = await bootEngineWithData();
	const played = [];
	const previous = eng.guiHooks.windowServices;
	eng.guiHooks.windowServices = { ...(previous ?? {}), playSound: (ref) => played.push(ref) };
	try {
		eng.guiScriptSvc().PlaySound("EFF_M10"); // InventoryCommon.py:921
		assert.deepEqual(played, ["EFF_M10"]);
	} finally {
		eng.guiHooks.windowServices = previous;
	}
});

test("SOUND-4: the old invented name is gone from the GUI scripts", async () => {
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
			for (const m of source.matchAll(/(?:svc|svcInner|services)\.playDefaultSound\b/g)) {
				offenders.push(
					`${dir ? `${dir}/` : ""}${file}:${source.slice(0, m.index).split("\n").length}`,
				);
			}
		}
	}
	assert.deepEqual(offenders, []);
});
