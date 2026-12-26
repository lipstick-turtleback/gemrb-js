// r1444 — rule-12/verbatim: Button_SetPLT's fallback now logs upstream's
// GetPaperdollImage "BAM/PLT not found for ref: {}" WARNING (CharAnimations.cpp:2993)
// when the BAM factory is missing, and "Paperdoll picture is null ({})" /
// "Picture is null ({})" ERRORs (GUIScript.cpp:3477/:3484, were one rephrased
// WARNING); GameControl::TryToPick's default arm is upstream's exact
// "Invalid pick target of type {}" (GameControl.cpp:1837, was prefixed "TryToPick: ").
// SPDX-License-Identifier: GPL-2.0-or-later
import assert from "node:assert/strict";
import test from "node:test";
import { LogLevel } from "@gemrb-js/formats/core/Logging/Logger.js";
import {
	addLogWriter,
	getMainLogLevel,
	setMainLogLevel,
	toggleLogging,
} from "@gemrb-js/formats/core/Logging/Logging.js";
import { GameControl } from "../src/core/GUI/GameControl.js";
import { setPlt } from "../src/plugins/GUIScript/GUIScript.js";

function capture(fn) {
	const lines = [];
	toggleLogging(false, true);
	toggleLogging(true);
	addLogWriter({
		writeLogMessage(m) {
			const levelName = Object.keys(LogLevel).find((k) => LogLevel[k] === m.level) ?? m.level;
			lines.push(`${levelName} [${m.owner ?? ""}] ${m.message ?? ""}`);
		},
		flush() {},
	});
	const previous = getMainLogLevel();
	setMainLogLevel(LogLevel.INTERNAL);
	try {
		return { lines, result: fn() };
	} finally {
		setMainLogLevel(previous);
		toggleLogging(false, true);
	}
}

function mkButton() {
	return {
		pictures: [],
		setPicture(p) {
			this.picture = p;
		},
		clearPictureList() {
			this.pictures = [];
		},
		stackPicture(p) {
			this.pictures.push(p);
		},
		setFlags() {},
	};
}

test("r1444 setPlt BAM fallback logs BAM/PLT not found + Paperdoll picture is null (CharAnimations.cpp:2993, GUIScript.cpp:3477)", () => {
	const gs = {
		getPlt: () => null,
		gameData: { getFactoryResource: () => null },
		getPalette256: () => null,
		getPalette16: () => null,
		getTranslucentShadows: () => false,
	};
	const { lines } = capture(() => setPlt(gs, mkButton(), "NOPE", [-1], 0));
	assert.deepEqual(lines, [
		"WARNING [GetPaperdollImage] BAM/PLT not found for ref: NOPE",
		"ERROR [Button_SetPLT] Paperdoll picture is null (NOPE)",
	]);
});

test("r1444 setPlt PLT branch logs Picture is null (GUIScript.cpp:3484)", () => {
	const gs = {
		getPlt: () => ({ getSprite2D: () => null }),
		gameData: { getFactoryResource: () => null },
		getPalette256: () => ({}),
		getPalette16: () => null,
		getTranslucentShadows: () => false,
	};
	const { lines } = capture(() => setPlt(gs, mkButton(), "PLT01", [-1], 0));
	assert.deepEqual(lines, ["ERROR [Button_SetPLT] Picture is null (PLT01)"]);
});

test("r1444 tryToPick default arm logs upstream verbatim 'Invalid pick target of type {}' (GameControl.cpp:1837)", () => {
	const source = { setModal() {}, commandActor() {} };
	const tgt = { Type: 9 };
	const { lines } = capture(() =>
		GameControl.prototype.tryToPick.call({ services: {} }, source, tgt),
	);
	assert.deepEqual(lines, ["ERROR [GameControl] Invalid pick target of type 9"]);
});
