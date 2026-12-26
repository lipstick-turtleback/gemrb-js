// The sound actions read core->GetAudioPlayback()/GetAudioSettings() directly, like upstream.
// SPDX-License-Identifier: GPL-2.0-or-later
//
// Actions.cpp:1933–1955, 7437–7444 — upstream does not hand a bare resource to the driver:
// each variant picks an AudioPreset, an SFXChannel and (where relevant) a position, and the
// pick is the behaviour —
//
//	PlaySound:         int0 ? PlaySpeech(ref, ConfigPresetByChannel(Char0, Pos))
//	                        : Play(ref, Spatial, Char0, Pos)
//	PlaySoundPoint:    Play(ref, Spatial, Actions, parameters->pointParameter)
//	PlaySoundNotRanged: Play(ref, ScreenAction, Actions)
//	SpellCastEffect:   Play(ref, SpatialVoice, Dialog | Char0+InParty-1 | Monster, Pos)
//
// The port had one transposed seam — `playSound(sender, ref, third)` — whose third argument meant
// "speech flag" at one call site, "a Point" at another and "the sender's position" at a third,
// and whose boot body ignored all of it and played the raw WAV through the backend. Every action
// sound therefore bypassed AudioPlayback: no channel volumes, no spatial monitor registration, no
// speech source. `Playback.cpp:61–92` (the preset/channel overloads) was ported but unreachable
// from script actions.

import assert from "node:assert/strict";
import test from "node:test";
import { AudioPreset, SFXChannel } from "@gemrb-js/formats/core/Audio/AudioSettings.js";
import { IE } from "@gemrb-js/formats/includes/ie_stats.js";
import { gameFolder } from "@gemrb-js/test-kit/game-folder";
import { ScriptableType } from "../src/core/Core.js";
import { actionLinksBatch } from "../src/core/GameScript/ActionLinks.js";

const handlers = Object.fromEntries(actionLinksBatch.map(([n, f]) => [n, f]));

const POS = { x: 100, y: 200 };
const POINT = { x: 700, y: 800 };

function actor({ InParty = 0, ea = IE.EA_NEUTRAL } = {}) {
	return {
		Type: ScriptableType.ST_ACTOR,
		Pos: POS,
		InParty,
		getStat: (s) => (s === IE.IE_EA ? ea : 0),
		fxqueue: {
			svc: () => ({ resolveEffect: () => 42 }),
			createEffect: () => ({ Parameters: [], Parameter4: 0 }),
		},
		setModal: () => {},
		// SpellCastEffect continues into the glow duration bookkeeping (Actions.cpp:7446–7474)
		setWait: () => {},
		getStat2: () => 0,
	};
}

function runtime({ target = null, settings = null } = {}) {
	const calls = [];
	return {
		matching: { getScriptableFromObject: () => target },
		audioSettings: settings ?? {
			configPresetByChannel: (channel, p) => ({ channel, position: p }),
		},
		audioPlayback: {
			playSpeech: (...a) => calls.push(["speech", ...a]),
			playAt: (...a) => calls.push(["at", ...a]),
			playPreset: (...a) => calls.push(["preset", ...a]),
		},
		_calls: calls,
	};
}

const action = (extra = {}) => ({
	int0Parameter: 0,
	int1Parameter: 0,
	string0Parameter: "CASTVOICE",
	string1Parameter: "",
	pointParameter: POINT,
	...extra,
});

test("PlaySoundPoint plays on the Actions channel at the action's point (Actions.cpp:1945–1949)", () => {
	const r = runtime();
	handlers.playsoundpoint(actor(), action({ string0Parameter: "WIND" }), r);
	assert.equal(r._calls.length, 1);
	const [kind, ref, preset, channel, point] = r._calls[0];
	assert.equal(kind, "at");
	assert.equal(ref, "WIND");
	assert.equal(preset, AudioPreset.SPATIAL);
	assert.equal(channel, SFXChannel.ACTIONS);
	assert.equal(point, POINT, "the action's point, not the sender's position");
});

test("PlaySoundNotRanged uses the ScreenAction preset, no position (Actions.cpp:1951–1955)", () => {
	const r = runtime();
	handlers.playsoundnotranged(actor(), action({ string0Parameter: "SLAM" }), r);
	assert.equal(r._calls.length, 1);
	assert.deepEqual(r._calls[0], ["preset", "SLAM", AudioPreset.SCREEN_ACTION, SFXChannel.ACTIONS]);
});

test("SpellCastEffect picks the voice channel by party slot or EA (Actions.cpp:7437–7444)", () => {
	const cases = [
		[{ InParty: 3 }, SFXChannel.CHAR0 + 2, "party slot 3 → Char0+2"],
		[{ InParty: 0, ea: IE.EA_EVILCUTOFF + 1 }, SFXChannel.MONSTER, "evil non-party → Monster"],
		[{ InParty: 0, ea: IE.EA_NEUTRAL }, SFXChannel.DIALOG, "neutral non-party → Dialog"],
	];
	for (const [opts, expected, label] of cases) {
		const r = runtime({ target: actor(opts) });
		handlers.spellcasteffect(actor(opts), action({ string0Parameter: "IWDCAST" }), r);
		const voice = r._calls.find((c) => c[0] === "at" && c[1] === "IWDCAST");
		assert.ok(voice, `${label}: the voice line plays`);
		assert.equal(voice[2], AudioPreset.SPATIAL_VOICE, `${label}: SpatialVoice preset`);
		assert.equal(voice[3], expected, label);
		assert.equal(voice[4], POS, `${label}: at the sender's position`);
	}
});

// The settings object is asked for the channel preset exactly like upstream (:1938), so a
// missing settings seam is a *silent* speech play rather than a crash — pin the call shape.
test("the speech limb asks AudioSettings for the Char0 preset at the sender position", () => {
	const asked = [];
	const settings = {
		configPresetByChannel: (channel, p) => {
			asked.push([channel, p]);
			return { channel };
		},
	};
	const r = runtime({ settings });
	handlers.playsound(actor(), action({ int0Parameter: 1 }), r);
	assert.deepEqual(asked, [[SFXChannel.CHAR0, POS]]);
	assert.deepEqual(r._calls[0], ["speech", "CASTVOICE", { channel: SFXChannel.CHAR0 }]);
});

const skip =
	process.env.GRB_TEST_DATA === "1"
		? false
		: "set GRB_TEST_DATA=1 to boot against the BG2 demo disc";

test("a booted engine gives the script runtime the engine AudioPlayback", { skip }, async () => {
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
	assert.equal(
		rt.playSound,
		undefined,
		"the transposed playSound(sender, ref, third) seam is gone",
	);
	assert.equal(typeof rt.audioPlayback?.playSpeech, "function", "core->GetAudioPlayback()");
	assert.equal(typeof rt.audioPlayback?.playAt, "function");
	assert.equal(typeof rt.audioSettings?.configPresetByChannel, "function");
	// the sndchann.2da table backs the preset lookup once the game data is loaded
	const config = rt.audioSettings.configPresetByChannel(SFXChannel.CHAR0, POS);
	assert.ok(config, "the Char0 preset resolves against the tabled channel volumes");
	assert.equal(config.spatial, true, "ConfigPresetByChannel marks the config spatial (:187)");
	assert.ok(config.position, "and carries the channel's position (:189)");
});
