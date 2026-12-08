// r1364 — ShareXP fidelity (Game.cpp:1228–1270): the SX_DIVIDE share is C++ int
// division, i.e. truncation toward zero — negative xp scripts (e.g. -7 over 2 alive)
// give -3 each, not floor's -4. Also pins the FT_MISC feedback block that was missing:
// the TOTAL post-CR amount is reported as GotXP (or LostXP for negative), skipped
// entirely when the per-PC share is 0, with the ONSCREEN_TEXT variant routed to
// GameControl::SetDisplayText(text, 120).
// SPDX-License-Identifier: GPL-2.0-or-later
import assert from "node:assert/strict";
import test from "node:test";
import { FT, GUIColors } from "../src/core/DisplayMessage.js";
import { HCStrings } from "../src/includes/strrefs.js";
import { Game, IE, SX } from "../src/index.js";

const mkPC = (o = {}) => ({
	stats: { [IE.IE_SEX]: 1, [IE.IE_STATE_ID]: 0, ...o.stats },
	getStat(s) {
		return this.stats[s] ?? 0;
	},
	setBase(s, v) {
		this.stats[s] = v;
	},
	xp: 0,
	addExperience(v) {
		this.xp += v;
	},
	...o,
});

function mkGame(feedback = true, onscreen = false) {
	const messages = [];
	const displayTexts = [];
	const g = new Game({
		// FT_MISC is a FeedbackLevel bit (Interface.h:243–253), queried via the
		// hasFeedback seam — not hasFeature (Game.cpp:1250, B6 fix)
		hasFeedback: (f) => feedback && f === FT.MISC,
		hasFeature: (f) => onscreen && f === 43, // ONSCREEN_TEXT
		displaymsg: {
			displayConstantStringValue: (idx, color, value) => messages.push([idx, color, value]),
			getStringReference: (idx) => idx + 1000,
			resolveStringRef: (ref) => `str#${ref}`,
		},
		gameControl: {
			setDisplayText: (text, time) => displayTexts.push([text, time]),
		},
	});
	return { g, messages, displayTexts };
}

test("r1364 ShareXP SX_DIVIDE truncates toward zero like C++ int division (Game.cpp:1240)", () => {
	const g = new Game();
	const a = mkPC();
	const b = mkPC();
	g.pcs = [a, b];
	g.shareXP(-7, SX.DIVIDE);
	assert.equal(a.xp, -3, "Math.trunc(-7/2) = -3, not floor's -4");
	assert.equal(b.xp, -3);
	g.shareXP(7, SX.DIVIDE);
	assert.equal(a.xp, 0, "-3 + trunc(7/2)=3");
});

test("r1364 ShareXP reports the TOTAL amount via FT_MISC (Game.cpp:1250–1261)", () => {
	const { g, messages } = mkGame();
	const a = mkPC();
	const b = mkPC();
	g.pcs = [a, b];
	g.shareXP(101, SX.DIVIDE);
	assert.equal(a.xp, 50);
	assert.deepEqual(
		messages,
		[[HCStrings.GotXP, GUIColors.XPCHANGE, 101]],
		"total 101, not the 50 share",
	);

	messages.length = 0;
	g.shareXP(-40, SX.DIVIDE);
	assert.deepEqual(
		messages,
		[[HCStrings.LostXP, GUIColors.XPCHANGE, 40]],
		"negative xp -> LostXP with abs value",
	);
});

test("r1364 ShareXP zero share shows no feedback (Game.cpp:1247)", () => {
	const { g, messages } = mkGame();
	g.pcs = [mkPC(), mkPC(), mkPC()];
	g.shareXP(2, SX.DIVIDE); // individual 0 -> early return before the feedback
	assert.equal(g.pcs[0].xp, 0);
	assert.deepEqual(messages, []);
});

test("r1364 ShareXP ONSCREEN_TEXT variant routes to GameControl::SetDisplayText (GameControl.cpp:2876)", () => {
	const { g, messages, displayTexts } = mkGame(true, true);
	g.pcs = [mkPC()];
	g.shareXP(500, 0);
	assert.deepEqual(displayTexts, [[`str#${HCStrings.GotXP + 1000}: 500`, 120]]);
	assert.deepEqual(messages, [], "no displaymsg constant in ONSCREEN_TEXT mode");
});

test("r1364 ShareXP without FT_MISC feedback stays silent", () => {
	const { g, messages, displayTexts } = mkGame(false);
	g.pcs = [mkPC()];
	g.shareXP(500, 0);
	assert.equal(g.pcs[0].xp, 500);
	assert.deepEqual(messages, []);
	assert.deepEqual(displayTexts, []);
});
