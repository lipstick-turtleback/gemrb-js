// Real-disc pin for the platform-web AudioService ACM path: a WAVC/ACM sound is
// decoded via decodeAcm into an AudioBuffer (createBuffer), not decodeAudioData.
// SPDX-License-Identifier: GPL-2.0-or-later

import assert from "node:assert/strict";
import test from "node:test";

const ENABLED = process.env.GRB_TEST_DATA === "1";
const skip = ENABLED ? false : "set GRB_TEST_DATA=1 to check against BG2 demo data";

function stubCtx() {
	const calls = { createBuffer: 0, decodeAudioData: 0 };
	const gain = { connect() {}, gain: { value: 1 } };
	return {
		calls,
		destination: {},
		createGain: () => gain,
		createBuffer(ch, len, rate) {
			calls.createBuffer++;
			calls.args = { ch, len, rate };
			return { getChannelData: () => new Float32Array(len) };
		},
		createBufferSource: () => ({
			buffer: null,
			loop: false,
			onended: null,
			connect: () => ({ connect() {} }),
			start() {},
			stop() {},
		}),
		async decodeAudioData() {
			calls.decodeAudioData++;
			return {};
		},
	};
}

test("AudioService decodes ACM (WAVC) via createBuffer", { skip }, async () => {
	const { createAudioService } = await import("@grb/platform-web/audio");
	const { bootEngine } = await import("@grb/engine");
	const { extToType } = await import("@grb/engine");
	const { NodeFilesystem } = await import("@grb/platform-node/filesystem");
	const { nodeCompression } = await import("@grb/platform-node/compression");
	const game = new URL("../../_blobs_/bg2-demo/game/", import.meta.url).pathname;
	const quiet = {
		warning() {},
		debug() {},
		message() {},
		error() {},
		once() {},
		getLevel: () => 0,
	};
	const eng = await bootEngine({
		filesystem: new NodeFilesystem(game),
		compression: nodeCompression,
		config: { gamePath: game },
		logger: quiet,
		getMilliseconds: () => 0,
	});
	const bytes = await eng.scheduler.getBytes("eff_m29", extToType("wav"));
	assert.ok(bytes?.length, "eff_m29 sound present");

	const ctx = stubCtx();
	class StubAudioContext {
		constructor() {
			Object.assign(this, ctx);
		}
	}
	const svc = createAudioService({ AudioContext: StubAudioContext });
	const handle = svc.playSound(bytes);
	assert.ok(handle > 0, "playSound returns a handle");
	await new Promise((r) => setTimeout(r, 50));
	assert.equal(ctx.calls.createBuffer, 1, "ACM decoded via createBuffer");
	assert.equal(ctx.calls.decodeAudioData, 0, "not the WAV path");
	assert.ok(ctx.calls.args.rate > 0, "sample rate decoded");
});
