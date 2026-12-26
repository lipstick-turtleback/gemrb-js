// DisplayStringCore's flags decide the limb — the opcode handlers must pass them.
// SPDX-License-Identifier: GPL-2.0-or-later
//
// FXOpcodes.cpp:4539, 8415, 8420, 8423, 4553 — upstream:
//
//	DisplayStringCore(target, str, DS_HEAD);                 // fx_display_string / fx_float_text
//	displaymsg->DisplayStringName(ref, GUIColors::WHITE, target,
//	                              STRING_FLAGS::SOUND | STRING_FLAGS::SPEECH);   // :4553
//
// `GSUtils.cpp:468–520` routes by flags: DS_CONSOLE → the message window, DS_HEAD/DS_AREA →
// `Sender->overHead`, and with *neither* bit the string is shown nowhere (only its sound plays).
// Two defects hid behind seams that did not carry the flags:
//
//   * the FX context hardcoded `displayScriptString(target, strref, DSF.HEAD)` inside the seam
//     and ignored the handler's argument, so a caller could not choose a limb — the flag was a
//     coincidence of the seam, not of the call site;
//   * `fx_display_string`'s normal path went through `displayStringName(strref, target)` into
//     `displayScriptString(target, strref, 0)`. With flags 0 an actor string has neither the
//     console nor the head limb (`GSUtils.cpp:481–520`), so a DisplayString effect displayed
//     **nothing at all** — upstream resolves it through `displaymsg->DisplayStringName` with
//     SOUND|SPEECH instead.
//
// Both seams now take the flags/colour the way DisplayMessage and GSUtils do.

import assert from "node:assert/strict";
import test from "node:test";
import { bootEngine } from "../src/boot.js";
import { GUIColors } from "../src/core/DisplayMessage.js";
import { Effect } from "../src/core/Effect.js";
import { DSF } from "../src/core/GameScript/ScriptFlags.js";
import { STRING_FLAGS } from "../src/core/StringMgr.js";
import { buildFxOpcodes } from "../src/plugins/FXOpcodes/handlers.js";

const desc = (name, ctx = {}) => buildFxOpcodes(ctx).find((d) => d.name === name);

const target = (extra = {}) => ({
	stateGet: () => 0,
	fxqueue: { hasEffectWithParamPair: () => null },
	...extra,
});

test("FloatText asks for the DS_HEAD limb (FXOpcodes.cpp:8423)", () => {
	const calls = [];
	const floatText = desc("FloatText", { displayStringCore: (...a) => calls.push(a) });
	const t = target();
	floatText.fn(null, t, Object.assign(new Effect(), { Parameter1: 1234, Parameter2: 0 }));
	assert.equal(calls.length, 1);
	assert.equal(calls[0][0], t);
	assert.equal(calls[0][1], 1234);
	assert.equal(calls[0][2], DSF.HEAD, "flags 0 would show nothing at all (GSUtils.cpp:497–520)");
});

test("FloatText's verbal-constant mode also asks for DS_HEAD (:8420)", () => {
	const calls = [];
	const floatText = desc("FloatText", { displayStringCoreVC: (...a) => calls.push(a) });
	floatText.fn(null, target(), Object.assign(new Effect(), { Parameter1: 7, Parameter2: 3 }));
	assert.equal(calls.length, 1);
	assert.equal(calls[0][1], 7);
	assert.equal(calls[0][2], DSF.HEAD);
});

test("DisplayString's unguarded path is DisplayStringName(ref, WHITE, target, SOUND|SPEECH) (:4553)", () => {
	const calls = [];
	const displayString = desc("DisplayString", { displayStringName: (...a) => calls.push(a) });
	const t = target();
	displayString.fn(null, t, Object.assign(new Effect(), { Parameter1: 24198 }));
	assert.deepEqual(calls, [[24198, GUIColors.WHITE, t, STRING_FLAGS.SOUND | STRING_FLAGS.SPEECH]]);

	// Protection:DisplayString suppresses the message entirely (:4552)
	const guarded = [];
	const g = target({ fxqueue: { hasEffectWithParamPair: () => ({}) } });
	desc("DisplayString", { displayStringName: (...a) => guarded.push(a) }).fn(
		null,
		g,
		Object.assign(new Effect(), { Parameter1: 1 }),
	);
	assert.deepEqual(guarded, []);
});

const skip =
	process.env.GRB_TEST_DATA === "1"
		? false
		: "set GRB_TEST_DATA=1 to boot against the BG2 demo disc";

// r1708: FloatText is a ToB/EE opcode; the SoA demo's effects.ids has no such name, so the
// descriptor resolved to null there. The law is checked on the default BG2:EE target.
const skipEE =
	process.env.GRB_TEST_EE === "1" ? false : "set GRB_TEST_EE=1 to boot against the BG2:EE disc";

test("a booted engine puts FloatText into the actor's overhead queue", {
	skip: skipEE,
}, async () => {
	const { NodeFilesystem } = await import("@gemrb-js/platform-node/filesystem");
	const { nodeCompression } = await import("@gemrb-js/platform-node/compression");
	const GAME = decodeURIComponent(
		new URL("../../../_blobs_/Baldur's Gate II Enhanced Edition/", import.meta.url).pathname,
	);
	const quiet = { warning() {}, debug() {}, message() {}, error() {}, getLevel: () => 0 };
	const eng = await bootEngine({
		filesystem: new NodeFilesystem(GAME),
		compression: nodeCompression,
		config: { gamePath: GAME },
		logger: quiet,
	});
	await eng.cache.prefetchArea("AR0601");
	const map = eng.game.getMap("AR0601", true);
	const pc = eng.createPartyMember({ classId: 2, level: 7, name: "TESTY" });
	eng.game.joinParty(pc);
	map.addActor(pc, true);
	const before = pc.overHead.getText();
	const opcode = eng.registry.resolveEffect("FloatText");
	eng.registry
		.getOpcodeDesc(opcode)
		.fn(
			null,
			pc,
			Object.assign(new Effect(), { Opcode: opcode, Parameter1: 24198, Parameter2: 0 }),
		);
	// DisplayStringCore prefetches the TLK string first, so the head limb lands asynchronously.
	for (let i = 0; i < 40 && pc.overHead.getText() === before; i++)
		await new Promise((resolve) => setTimeout(resolve, 25));
	assert.notEqual(pc.overHead.getText(), before, "the head limb received the text");
	assert.ok(pc.overHead.getText().length > 0);
});

test("a booted engine shows a DisplayString effect (flags 0 used to hide it entirely)", {
	skip,
}, async () => {
	const { NodeFilesystem } = await import("@gemrb-js/platform-node/filesystem");
	const { nodeCompression } = await import("@gemrb-js/platform-node/compression");
	const GAME = new URL("../../../_blobs_/bg2-demo/game/", import.meta.url).pathname;
	const quiet = { warning() {}, debug() {}, message() {}, error() {}, getLevel: () => 0 };
	const eng = await bootEngine({
		filesystem: new NodeFilesystem(GAME),
		compression: nodeCompression,
		config: { gamePath: GAME },
		logger: quiet,
	});
	const said = [];
	eng.onDisplayString = (text) => said.push(text);
	await eng.cache.prefetchArea("AR0601");
	const map = eng.game.getMap("AR0601", true);
	const pc = eng.createPartyMember({ classId: 2, level: 7, name: "TESTY" });
	eng.game.joinParty(pc);
	map.addActor(pc, true);
	const opcode = eng.registry.resolveEffect("DisplayString");
	const strref = 24198; // MD_SUCCESS: a plain sentence in the demo TLK
	eng.registry
		.getOpcodeDesc(opcode)
		.fn(null, pc, Object.assign(new Effect(), { Opcode: opcode, Parameter1: strref }));
	const expected = eng.getString(strref);
	assert.ok(expected.length > 0, "the demo TLK has the string");
	for (let i = 0; i < 40 && !said.length && pc.overHead.getText() === ""; i++)
		await new Promise((resolve) => setTimeout(resolve, 25));
	// either limb counts as displayed; what must not happen is "nowhere" (the old flags-0 path)
	assert.ok(
		said.length > 0 || pc.overHead.getText().length > 0,
		"the effect is displayed (console or head limb), not silently dropped",
	);
});
