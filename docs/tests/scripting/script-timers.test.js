// SPDX-License-Identifier: GPL-2.0-or-later
import assert from "node:assert/strict";
import test from "node:test";
import { variableTriggerLinks } from "../../../packages/engine/src/core/GameScript/VariableLinks.js";
import { GFFlags, Scriptable, ScriptableType } from "../../../packages/engine/src/index.js";
import { runExample } from "../chapters.js";

test("deadline predicates agree with the chapter across both clocks, wrap and invalid scope", () => {
	const { readDeadline } = runExample("scripting/script-timers");
	const triggers = new Map(variableTriggerLinks);
	for (const allowZero of [false, true])
		for (const real of [false, true]) {
			for (const deadline of [null, 0, 1, 7, 130, 0xffffffff])
				for (const now of [0, 1, 7, 129, 130, 131, 0xfffffff8, 0xffffffff]) {
					const game = { gameTime: real ? 100 : now, realTime: real ? now : 100 };
					const runtime = {
						variables: { game, checkVariable: () => deadline },
						hasFeature: (f) => allowZero && f === GFFlags.ZERO_TIMER_IS_VALID,
					};
					const actual = ["exact", "expired", "notexpired"].map((s) =>
						triggers.get(`${real ? "real" : ""}globaltimer${s}`)({}, {}, runtime),
					);
					assert.deepEqual(
						actual,
						Array.from(readDeadline(deadline, now, real, allowZero)),
						JSON.stringify({ deadline, now, real, allowZero }),
					);
				}
		}
});

test("numeric timers consume the deadline at equality", () => {
	let now = 100;
	const sender = new Scriptable(ScriptableType.ST_AREA, {
		getGameTime: () => now,
		defaultTicksPerSec: 15,
	});
	sender.startTimer(7, 2);
	const { consume } = runExample("scripting/script-timers");
	const entries = new Map([[7, 130]]);
	for (now of [129, 130, 130, 131]) assert.equal(sender.timerExpired(7), consume(entries, 7, now));
});
