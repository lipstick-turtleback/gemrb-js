// The opcode handlers' message seam must be displaymsg->DisplayConstantStringName, i.e.
// upstream's own signature (stridx, color, speaker) — not a name-keyed stand-in.
// SPDX-License-Identifier: GPL-2.0-or-later
//
// Upstream opcode handlers call, e.g. FXOpcodes.cpp:1992 (fx_set_poisoned_state, RPD_SNAKE):
//
//	displaymsg->DisplayConstantStringName(HCStrings::StateHeld, GUIColors::WHITE, target);
//
// Before r1474 the engine's opcode context exposed `displayConstantStringName(target, "Name")`
// instead: a hand-written seam that looked the string up by *name* and emitted it directly,
// skipping DisplayMessage (no speaker name, no colour, no SRefs personalization). The IWD
// opcodes already called it the upstream way — `(HCStrings.X, GUIColors.WHITE, target)` — so
// every one of those messages was silently mis-read (a strref used as a target). This pins the
// whole path: real boot → real opcode registry → real displaymsg → the host feedback sink.

import assert from "node:assert/strict";
import test from "node:test";
import { Effect } from "@gemrb-js/formats/core/Effect.js";
import { IE } from "@gemrb-js/formats/includes/ie_stats.js";
import { gameFolder } from "@gemrb-js/test-kit/game-folder";
import { bootEngine } from "../src/boot.js";
import { getDisplayMessage } from "../src/core/Interface.js";
import { OpcodeParams } from "../src/includes/opcode_params.js";
import { HCStrings } from "../src/includes/strrefs.js";

const ENABLED = process.env.GRB_TEST_DATA === "1";
const skip = ENABLED ? false : "set GRB_TEST_DATA=1 to boot against the BG2 demo disc";

const quiet = { warning() {}, debug() {}, message() {}, error() {}, getLevel: () => 0 };

async function bootWithPc() {
	const { NodeFilesystem } = await import("@gemrb-js/platform-node/filesystem");
	const { nodeCompression } = await import("@gemrb-js/platform-node/compression");
	const GAME = gameFolder("bg2-demo/game/");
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
	return { eng, pc, said };
}

test("State:Poisoned's snakebite message reaches displaymsg with upstream's arguments", {
	skip,
}, async () => {
	const { eng, pc, said } = await bootWithPc();
	// fx_set_poisoned_state (FXOpcodes.cpp:1921–2010): RPD_SNAKE paralyses and, on the first
	// apply, prints HCStrings::StateHeld through displaymsg.
	const opcode = eng.registry.resolveEffect("State:Poisoned");
	const desc = eng.registry.getOpcodeDesc(opcode);
	assert.equal(desc?.name, "State:Poisoned");
	const fx = Object.assign(new Effect(), {
		Opcode: opcode,
		Parameter1: 5,
		Parameter2: OpcodeParams.RPD_SNAKE,
		FirstApply: 1,
	});
	assert.equal(desc.fn(null, pc, fx), 1 /* FX_APPLIED */);
	assert.equal(pc.getStat(IE.IE_HELD), 1, "snakebite sets IE_HELD");
	assert.ok(pc.getStat(IE.IE_STATE_ID) & IE.STATE_HELPLESS, "and STATE_HELPLESS");
	// The message is the strref's text, not "undefined" or a strref number: the seam now goes
	// through DisplayMessage, which resolves SRefs.Get(stridx, speaker) against strings.2da and
	// then the TLK. Resolve the same reference independently to know what to expect.
	const resolved = getDisplayMessage().getStringReference(HCStrings.StateHeld, pc);
	const expected = eng.getString(resolved);
	assert.ok(expected.length > 0, "the demo TLK has the StateHeld string");
	// DisplayConstantStringName formats through DisplayFormatName (DisplayMessage.cpp:23):
	// "[color=speaker]NAME - [/color][p][color=text]TEXT[/color][/p]" (r1708: the test
	// expected the bare text, which upstream never prints for a named speaker).
	assert.equal(said.length, 1, "exactly one StateHeld line");
	assert.match(
		said[0],
		/^\[color=[0-9A-F]{8}\][^\]]* - \[\/color\]\[p\]\[color=[0-9A-F]{8}\](.*)\[\/color\]\[\/p\]$/,
	);
	assert.equal(said[0].match(/\[p\]\[color=[0-9A-F]{8}\](.*)\[\/color\]\[\/p\]$/)[1], expected);
});
