// DisplayConstantStringName carries (stridx, colour, speaker) — the speaker is who the
// message is attributed to, and the colour is what the line is drawn in.
// SPDX-License-Identifier: GPL-2.0-or-later
//
// Upstream signature (DisplayMessage.h; DisplayMessage.cpp:302–316):
//
//	void DisplayConstantStringName(HCStrings stridx, GUIColors color, const Scriptable* speaker) const
//
// and every feedback call site passes all three. The engine method was faithful, but the boot
// seams the callers reached were arg-dropping stand-ins:
//
//	displayConstantStringName: (idx, actor) => emitString(hcString(idx, actor), actor)   // actor services
//	displayConstantString       : (idx, actor) => emitString(hcString(idx, actor), actor) // GameControl services
//	displayConstantStringName   : (idx, _color, actor) => emitString(hcString(idx, actor), actor)
//
// so `Actor::GetEncumbranceFactor`'s HalfSpeed/CantMove, the death/damage counters, the
// wild-mage level notes, the bard-song and concealment reports, and GameControl's
// FamiliarNoHands/NoSeeNoCast feedback all displayed raw TLK text: no colour and, because the
// raw sink never runs DisplayStringName's speaker formatting, no "Name:" attribution.

import assert from "node:assert/strict";
import test from "node:test";
import { IE } from "@gemrb-js/formats/includes/ie_stats.js";
import { gameFolder } from "@gemrb-js/test-kit/game-folder";
import { ScriptableType } from "../src/core/Core.js";
import { DisplayMessage, GUIColors } from "../src/core/DisplayMessage.js";
import { GameControl, TargetMode } from "../src/core/GUI/GameControl.js";
import { Actor } from "../src/core/Scriptable/Actor.js";
import { HCStrings } from "../src/includes/strrefs.js";

// --- the actor feedback sites (Actor.cpp:5323, 5328) ------------------------------------

function actorCtx({ weight = 10, max = 100, feedback = true } = {}) {
	const reported = [];
	const ctx = {
		third: false,
		BaseStats: { [IE.IE_EA]: IE.EA_PC },
		inventory: { getWeight: () => weight },
		getMaxEncumbrance: () => max,
		services: {
			hasFeedback: () => feedback,
			displaymsg: { displayConstantStringName: (...a) => reported.push(a) },
		},
	};
	return { ctx, reported };
}

test("GetEncumbranceFactor reports HalfSpeed with (WHITE, this) (Actor.cpp:5323)", () => {
	const { ctx, reported } = actorCtx({ weight: 150, max: 100 }); // > max, <= 2*max
	assert.equal(Actor.prototype.getEncumbranceFactor.call(ctx, true), 2);
	assert.equal(reported.length, 1);
	const [strIdx, color, speaker] = reported[0];
	assert.equal(strIdx, HCStrings.HalfSpeed);
	assert.equal(color, GUIColors.WHITE);
	assert.equal(speaker, ctx, "the encumbered actor is the speaker");
});

test("GetEncumbranceFactor reports CantMove with (WHITE, this) (Actor.cpp:5328)", () => {
	const { ctx, reported } = actorCtx({ weight: 250, max: 100 });
	assert.equal(Actor.prototype.getEncumbranceFactor.call(ctx, true), 123456789);
	const [strIdx, color, speaker] = reported[0];
	assert.equal(strIdx, HCStrings.CantMove);
	assert.equal(color, GUIColors.WHITE);
	assert.equal(speaker, ctx);
});

test("the encumbrance report honours the FT_STATES feedback gate (:5322, :5327)", () => {
	const { ctx, reported } = actorCtx({ weight: 250, max: 100, feedback: false });
	Actor.prototype.getEncumbranceFactor.call(ctx, true);
	assert.equal(reported.length, 0, "no feedback channel → no message");
});

// --- GameControl's container feedback (GameControl.cpp:2026) ----------------------------

test("a familiar picking up a container reports FamiliarNoHands in WHITE (GameControl.cpp:2026)", () => {
	const reported = [];
	const clicked = [];
	const actor = {
		Type: ScriptableType.ST_ACTOR,
		getStat: (s) => (s === IE.IE_SEX ? 0 : 0),
		getBase: (s) => (s === IE.IE_EA ? IE.EA_FAMILIAR : 0),
		getGlobalID: () => 11,
	};
	const container = {
		Flags: 0,
		Pos: { x: 1, y: 1 },
		addTrigger: (t) => clicked.push(t),
		getScriptName: () => "CHEST1",
	};
	const ctx = {
		targetMode: TargetMode.None,
		spellCount: 0,
		targetTypes: 0,
		services: {
			setEventFlag: () => {},
			displaymsg: {
				displayConstantString: (...a) => reported.push(a),
				displayConstantStringName: () => assert.fail("the plain limb is the one upstream uses"),
			},
		},
	};
	GameControl.prototype.handleContainer.call(ctx, container, actor);
	assert.equal(reported.length, 1);
	const [strIdx, color, speaker] = reported[0];
	assert.equal(strIdx, HCStrings.FamiliarNoHands);
	assert.equal(color, GUIColors.WHITE);
	assert.equal(speaker, actor);
	assert.deepEqual(clicked, [], "the container must not register the click");
});

// --- what the engine method does with the colour + speaker ------------------------------

test("DisplayConstantStringName attributes the line to the speaker and keeps the colour", () => {
	const markup = [];
	const dm = new DisplayMessage({
		getString: () => "Minsc: I grow tired",
		displayMarkup: (text) => markup.push(text),
		getPalette16: () => null,
	});
	const speaker = {
		Type: ScriptableType.ST_ACTOR,
		getDefaultName: () => "Minsc",
		getBase: () => 0,
	};
	dm.displayConstantStringName(HCStrings.Death, GUIColors.WHITE, speaker);
	assert.equal(markup.length, 1);
	// DisplayStringName's speaker limb (DisplayMessage.cpp:350–372): "<colour>Name - </colour>"
	// followed by the text in the requested colour. The old seam emitted the bare TLK text.
	assert.ok(markup[0].includes("Minsc - "), "the speaker name is part of the formatted line");
	assert.ok(markup[0].includes("[color="), "the line is drawn in the caller's colour");
});

// --- boot: the arg-dropping stand-ins are gone ----------------------------------------

const skip =
	process.env.GRB_TEST_DATA === "1"
		? false
		: "set GRB_TEST_DATA=1 to boot against the BG2 demo disc";

test("a booted engine has no arg-dropping displayConstantString(Name) seam", { skip }, async () => {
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
	const services = eng.game.services;
	assert.equal(typeof services.displaymsg.displayConstantStringName, "function");
	assert.equal(
		services.displayConstantStringName,
		undefined,
		"the 2-arg actor-services stand-in is gone",
	);
	// and the engine method carries the speaker through to the host sink
	const said = [];
	eng.onDisplayString = (text) => said.push(text);
	const pc = eng.createPartyMember({ classId: 2, level: 7, name: "TESTY" });
	services.displaymsg.displayConstantStringName(HCStrings.Death, GUIColors.WHITE, pc);
	assert.equal(said.length, 1, "the message reached the host sink");
});
