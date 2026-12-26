// SPDX-License-Identifier: GPL-2.0-or-later
// Sounds of real games on SDL's mixer, with nobody to hear them.
import assert from "node:assert/strict";
import test from "node:test";
import { bootEngine, composeAreaView } from "@gemrb-js/engine";
import { setUpdateScripts } from "@gemrb-js/engine/core/Interface.js";
import { nodeCompression } from "@gemrb-js/platform-node/compression";
import { NodeFilesystem } from "@gemrb-js/platform-node/filesystem";
import { createSDL } from "@gemrb-js/sdl";
import { gameFolder } from "@gemrb-js/test-kit/game-folder";

const DEMO = gameFolder("bg2-demo/game/");
const BG2EE = gameFolder("Baldur's Gate II Enhanced Edition/");
const skip = process.env.GRB_TEST_EE !== "1" && "set GRB_TEST_EE=1 to check against BG2:EE data";
const quiet = {
	warning() {},
	error() {},
	fatal() {},
	once() {},
	debug() {},
	message() {},
	combat() {},
	getLevel: () => 0,
};

/** SDL's mixer on its dummy driver; `played` has the size of each sound that got a channel. */
function listening() {
	const audio = createSDL();
	const played = [];
	const playChannel = audio.Mix_PlayChannel;
	audio.Mix_PlayChannel = (channel, chunk, loops) => {
		played.push(chunk.alen);
		return playChannel(channel, chunk, loops);
	};
	return { audio, played };
}

test("script PlaySound reaches the audio seam; a missing sound warns like ResourceManager (real disc)", {
	skip:
		process.env.GRB_TEST_DATA !== "1" && "set GRB_TEST_DATA=1 to boot against the BG2 demo disc",
}, async () => {
	const { audio, played } = listening();
	const warnings = [];
	const logger = { ...quiet, warning: (...args) => warnings.push(args) };
	const eng = await bootEngine({
		filesystem: new NodeFilesystem(DEMO),
		compression: nodeCompression,
		config: { gamePath: DEMO },
		logger,
		audio,
		getMilliseconds: () => 0,
	});
	setUpdateScripts(true); // r2330: this harness drives GlobalTimer::Update outside GameLoop (Interface.cpp:1898–1900)
	const area = await composeAreaView({ scheduler: eng.scheduler, name: "AR0602", logger: quiet });
	eng.cache.setSearchmap("AR0602", area.searchmap);
	await eng.cache.prefetchArea("AR0602");
	const map = eng.game.getMap("AR0602", true);
	map.Scripts.fill(null);
	map.actors.length = 0;
	const pc = eng.createPartyMember({ classId: 2, level: 7, name: "FIGHTER" });
	pc.setPos({ x: 3666, y: 2878 }, true);
	map.addActor(pc, true);
	warnings.length = 0;
	// Actions.cpp:1933–1944 → AudioPlayback::Play (the NEWGAME disintegrate sting, eff_m20)
	pc.addAction(eng.textCompiler.generateAction('PlaySound("EFF_M20")'), eng.scriptRuntime);
	pc.addAction(eng.textCompiler.generateAction('PlaySound("NOSUCHSD")'), eng.scriptRuntime);
	for (let i = 0; i < 5; i++) eng.game.updateScripts();
	// AudioPlayback::Play → SDLAudioBackend::LoadSound (SDLAudio.cpp:371–402) → Mix_PlayChannel
	// (ChannelManager.cpp:44)
	assert.equal(played.length, 1, "the existing sound reaches a mixer channel");
	assert.ok(played[0] > 1000, "with its decoded PCM");
	const miss = warnings.filter(([mod]) => mod === "ResourceManager");
	assert.equal(miss.length, 1, "the missing sound is reported once");
	assert.match(miss[0].slice(1).join(" "), /Couldn't find.*NOSUCHSD/);
});

test("playDefaultSound resolves DS_* indices through defsound.2da and plays the WAV", {
	skip,
}, async () => {
	const { audio, played } = listening();
	const eng = await bootEngine({
		filesystem: new NodeFilesystem(BG2EE),
		compression: nodeCompression,
		audio,
		config: { gamePath: BG2EE },
		logger: quiet,
		getMilliseconds: () => 0,
	});
	const rt = eng.game.services.scriptRuntime;
	rt.playDefaultSound(31); // '*' in defsound.2da → silent
	rt.playDefaultSound(0); // row 0 → a real WAV
	await new Promise((r) => setTimeout(r, 300));
	assert.equal(played.length, 1);
	assert.ok(played[0] > 0);
});

test("DisplayStringCoreVC (GSUtils.cpp:434–466): strref → console text; no strref → the soundset's WAV", {
	skip,
}, async () => {
	const { audio, played } = listening();
	const eng = await bootEngine({
		filesystem: new NodeFilesystem(BG2EE),
		compression: nodeCompression,
		audio,
		config: { gamePath: BG2EE },
		logger: quiet,
		getMilliseconds: () => 0,
	});
	const rt = eng.game.services.scriptRuntime;
	const lines = [];
	eng.onDisplayString = (t) => lines.push(t);
	eng.dictionary.set("Subtitles", 1);
	const speaker = (strref) => ({
		Type: 0,
		Pos: { x: 0, y: 0 },
		getCurrentArea: () => ({}),
		getVerbalConstant: () => strref,
		getVerbalConstantSound: (o) => {
			o.ref = "AMB_D03A";
		},
		getStat: () => 0,
	});
	await eng.cache.prefetchString?.(10134);
	rt.displayStringCoreVC(speaker(10134), 5, 4);
	rt.displayStringCoreVC(speaker(0xffffffff), 5, 4);
	await new Promise((r) => setTimeout(r, 300));
	assert.equal(played.length, 1, "soundset fallback plays the WAV");
	assert.ok(lines.length >= 1, "strref path emits the text");
});
