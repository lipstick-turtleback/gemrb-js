// PlayDefaultSound takes the SFX channel, and the channel picks the ScreenAction preset.
// SPDX-License-Identifier: GPL-2.0-or-later
//
// Upstream's default-sound calls always name their channel (Playback.cpp:124–127 routes the
// channel through AudioSettings::ConfigPresetScreenAction):
//
//	Actions.cpp:2966,2988,2994,3007   PlayDefaultSound(DS_GOTXP, SFXChannel::Actions)
//	GSUtils.cpp:2583                  PlayDefaultSound(DS_GOTXP, SFXChannel::Actions)
//	Actions.cpp:2642–2644             PlayDefaultSound(fail, ConfigPresetByChannel(Actions, *p))
//	Actor.cpp:10036                    PlayDefaultSound(DS_ITEM_GONE, SFXChannel::GUI)
//
// The port dropped the channel at every one of those sites (`playDefaultSound(index)`), so the
// ported AudioPlayback played them all on channel 0 — the Narrator's volume/preset — instead of
// the Actions or GUI channel, and the failed-door sound lost the door's own spatialisation.

import assert from "node:assert/strict";
import test from "node:test";
import { AudioPreset, SFXChannel } from "@gemrb-js/formats/core/Audio/AudioSettings.js";
import { IE } from "@gemrb-js/formats/includes/ie_stats.js";
import { gameFolder } from "@gemrb-js/test-kit/game-folder";
import { ScriptableType } from "../src/core/Core.js";
import { actionLinksBatch } from "../src/core/GameScript/ActionLinks.js";
import { Actor } from "../src/core/Scriptable/Actor.js";
import { HCStrings } from "../src/includes/strrefs.js";

const handlers = Object.fromEntries(actionLinksBatch.map(([n, f]) => [n, f]));

function runtime({ target = null, preset = true } = {}) {
	const calls = [];
	return {
		matching: {
			getScriptableFromObject: () => target,
			game: { shareXP: (xp) => calls.push(["shareXP", xp]) },
		},
		variables: { checkVariable: () => 0 },
		hasFeedback: () => true,
		displaymsg: { displayConstantStringValue: () => {} },
		audioSettings: preset
			? { configPresetByChannel: (channel, p) => ({ channel, position: p }) }
			: null,
		audioPlayback: {
			playDefaultSoundConfig: (index, config) => calls.push(["config", index, config]),
		},
		playDefaultSound: (index, channel) => calls.push(["default", index, channel]),
		_calls: calls,
	};
}

const action = (extra = {}) => ({
	int0Parameter: 0,
	int1Parameter: 0,
	string0Parameter: "",
	pointParameter: { x: 0, y: 0 },
	...extra,
});

test("AddExperienceParty plays DS_GOTXP on the Actions channel (Actions.cpp:2988)", () => {
	const r = runtime();
	handlers.addexperienceparty({}, action({ int0Parameter: 1200 }), r);
	const sound = r._calls.find((c) => c[0] === "default");
	assert.deepEqual(r._calls[0], ["shareXP", 1200]);
	assert.deepEqual(sound, ["default", 31, SFXChannel.ACTIONS]);
});

test("AddExperiencePartyGlobal plays DS_GOTXP on the Actions channel (Actions.cpp:2994)", () => {
	const r = runtime();
	handlers.addexperiencepartyglobal({}, action({ string0Parameter: "X" }), r);
	const sound = r._calls.find((c) => c[0] === "default");
	assert.deepEqual(sound, ["default", 31, SFXChannel.ACTIONS]);
});

// --- the failed-door sound is spatialised at the door (Actions.cpp:2642–2644) ----------

test("a failed ToggleDoor plays the open/close failure on the Actions channel at the door", () => {
	const reported = [];
	const door = {
		Flags: 0,
		LockedStrRef: -1,
		isOpen: () => true,
		getClosestApproach: () => ({ point: { x: 350, y: 420 }, distance: 5 }),
		tryUnlock: () => false,
		addTrigger: () => {},
	};
	const actor = {
		Type: ScriptableType.ST_ACTOR,
		Pos: { x: 300, y: 400 },
		getGlobalID: () => 9,
		getCurrentArea: () => ({ getDoorByGlobalID: () => door }),
		setModal: () => {},
		setOrientationFromPoints: () => {},
		releaseCurrentAction: () => {},
	};
	const r = runtime();
	r.displaymsg = { displayMsgAtLocation: () => {} };
	r.maxOperatingDistance = 40;
	handlers.nidspecial9(actor, action({ int0Parameter: 9 }), r);
	const sound = r._calls.find((c) => c[0] === "config");
	assert.ok(sound, "the config overload is used, not the bare channel");
	assert.equal(sound[1], 8, "DS_CLOSE_FAIL (the door is open)");
	assert.equal(sound[2].channel, SFXChannel.ACTIONS);
	assert.deepEqual(sound[2].position, { x: 350, y: 420 }, "spatialised at the closest approach");
	// with no AudioSettings seam the channel form still names the Actions channel
	const plain = runtime({ preset: false });
	plain.displaymsg = { displayMsgAtLocation: () => {} };
	plain.maxOperatingDistance = 40;
	handlers.nidspecial9(actor, action({ int0Parameter: 9 }), plain);
	assert.deepEqual(
		plain._calls.find((c) => c[0] === "default"),
		["default", 8, SFXChannel.ACTIONS],
	);
});

// --- the last charge of an item is a GUI sound (Actor.cpp:10036) ------------------------

test("ChargeItem's DS_ITEM_GONE plays on the GUI channel (Actor.cpp:10036)", () => {
	const calls = [];
	const ctx = {
		services: {
			setEventFlag: () => {},
			gameData: { getItem: () => null, getItemAnimation: () => 0 },
			playDefaultSound: (index, channel) => calls.push([index, channel]),
		},
		inventory: { breakItemSlot: () => {} },
		isSelected: () => false,
		AttackStance: 0xff,
	};
	const creItem = { ItemResRef: "POTN01", Usages: [0, 0, 0] };
	const item = { useCharge: () => 1 /* CHG_BREAK */ };
	Actor.prototype.chargeItem.call(ctx, 0, 0, creItem, item, false);
	assert.deepEqual(calls, [[9, SFXChannel.GUI]]);
});

const skip =
	process.env.GRB_TEST_DATA === "1"
		? false
		: "set GRB_TEST_DATA=1 to boot against the BG2 demo disc";

test("a booted engine's default-sound seam forwards the channel", { skip }, async () => {
	const { bootEngine } = await import("../src/boot.js");
	const { NodeFilesystem } = await import("@gemrb-js/platform-node/filesystem");
	const { nodeCompression } = await import("@gemrb-js/platform-node/compression");
	const GAME = gameFolder("bg2-demo/game/");
	const quiet = { warning() {}, debug() {}, message() {}, error() {}, getLevel: () => 0 };
	const eng = await bootEngine({
		filesystem: new NodeFilesystem(GAME),
		compression: nodeCompression,
		config: { gamePath: GAME },
		logger: quiet,
	});
	const rt = eng.scriptRuntime;
	// the seam forwards the caller's channel into AudioPlayback (Playback.cpp:57–81)
	const seen = [];
	const orig = rt.audioPlayback.playDefaultSound;
	rt.audioPlayback.playDefaultSound = (index, channel) => {
		seen.push([index, channel]);
		return orig.call(rt.audioPlayback, index, channel);
	};
	rt.playDefaultSound(31, SFXChannel.ACTIONS);
	rt.playDefaultSound(31);
	rt.audioPlayback.playDefaultSound = orig;
	assert.deepEqual(seen, [
		[31, SFXChannel.ACTIONS],
		[31, 0],
	]);
});
