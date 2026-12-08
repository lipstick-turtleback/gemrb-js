// Wave 19 W19-S1-01 (≡ W19-S4-01) — the opcode context is captured at build time.
//
// GemRB hands each effect plugin one context at `Globals::Init` (EffectQueue.cpp:34–48,
// :108–118) and the port's builders **copy** what they are given
// (`plugins/FXOpcodes/handlers.js:5837` — `const c = { …stubs, ...ctx }`). Wave 18 fixed the
// missing names by extending boot's fill-in list, but the loop runs *after*
// `buildFxOpcodes(fxctx)`, so the copy the 375 FX handlers hold never learned them and opcode
// 0x133 Reveal:Tracks kept skipping `GameControl::SetTracker` (FXOpcodes.cpp:7917–7923).
//
// These three pins split the law in two: (1) the snapshot semantics themselves, (2) the boot
// order that the fix corrected, so neither can regress silently.
// SPDX-License-Identifier: GPL-2.0-or-later
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import test from "node:test";

import { buildFxOpcodes } from "../src/plugins/FXOpcodes/handlers.js";

const SRC = new URL("../src/", import.meta.url).pathname;
const read = (rel) => readFileSync(join(SRC, rel), "utf8");

/** A tracker target: the handler only needs an area object and a parameter. */
function target(calls) {
	return {
		getCurrentArea: () => ({}),
		setTracker: (who, track) => calls.push([who, track]),
	};
}

/** The `Reveal:Tracks` descriptor (op 0x133), invoked the way the registry invokes it. */
function revealTracks(ctx) {
	const desc = buildFxOpcodes(ctx).find((d) => d.name === "Reveal:Tracks");
	assert.ok(desc, "the FX plugin still registers Reveal:Tracks");
	return desc;
}

test("W19-S1-01: a name added to the context after buildFxOpcodes never reaches a handler", () => {
	const calls = [];
	const ctx = {}; // boot's fxctx before the fill-in loop
	const desc = revealTracks(ctx);
	// r2201's shape: the name arrives 15 lines later, on the object the builder copied *from*.
	ctx.getGameControl = () => ({ setTracker: (who, track) => calls.push([who, track]) });
	const fx = { Parameter1: 7, Parameter2: 1 };
	desc.fn(null, target(calls), fx);
	assert.deepEqual(
		calls,
		[],
		"fill-after-build is inert: the handlers hold the copy, not the source object",
	);
});

test("W19-S1-01: with the context already complete, Reveal:Tracks calls SetTracker (FXOpcodes.cpp:7917–7923)", () => {
	const calls = [];
	const desc = revealTracks({
		getGameControl: () => ({ setTracker: (who, track) => calls.push([who, track]) }),
	});
	const tgt = target(calls);
	const fx = { Parameter1: 7, Parameter2: 1 };
	desc.fn(null, tgt, fx);
	assert.deepEqual(calls, [[tgt, 7]], "GameControl::SetTracker(target, Parameter1)");
});

test("W19-S1-01: boot registers the FX plugin after the fill-in loop, beside IWD/PST", () => {
	const boot = read("boot.js");
	const build = boot.indexOf("buildFxOpcodes(fxctx)");
	assert.ok(build > 0, "boot.js still builds the FX plugin");
	// Every key the loop copies must already be on fxctx when the plugin is built. The last
	// name in the list is the sharpest witness: `getEffect` (Interface.cpp:3721–3736).
	const lastFilled = boot.indexOf('"getEffect",');
	assert.ok(lastFilled > 0, "the fill-in list still carries getEffect");
	assert.ok(
		lastFilled < build,
		"boot.js must fill fxctx before buildFxOpcodes(fxctx) — a copy made first never learns the name",
	);
	// The three plugins are registered together, all after the fill.
	const iwd = boot.indexOf("buildIwdOpcodes(fxctx)");
	const pst = boot.indexOf("buildPstOpcodes(fxctx)");
	assert.ok(build < iwd && iwd < pst, "FX registers beside IWD/PST, after the fill");
});
