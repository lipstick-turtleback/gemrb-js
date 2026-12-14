// SPDX-License-Identifier: GPL-2.0-or-later
// docs/engine/mechanics/world/party-rest.md §"Actor recovery arithmetic" — the partial-rest
// detox, driven through the real Actor.rest (Actor.cpp:9315–9327):
//   detox = hours * hour_sec / min(100, intoxcon.RECOVERY_RATE)   when the table exists,
//   detox = hours * 25                                            when it does not,
// subtracted from base IE_INTOXICATION additively. The shipped table's rate is 12 for every
// row, so the two paths agree at 25/hour — the distinguishing input is another rate.
// One canary: with the table present and a nonpositive rate upstream divides by zero (rate 0)
// or adds intoxication (negative rate); the port falls back to 25/hour (ledger PRST-6).
import assert from "node:assert/strict";
import test from "node:test";
import { Actor } from "../../../packages/engine/src/core/Scriptable/Actor.js";
import { IE } from "../../../packages/engine/src/includes/ie_stats.js";

const game = () => ({ time: { hour_sec: 300 }, gameTime: 1000, services: {} });

/** `loadTable("intoxcon")` answering one RECOVERY_RATE for every Constitution row. */
const intoxTable = (rate) => ({ queryFieldSigned: () => rate });

function actor({ intox = 100, con = 12, rate = null, table = true } = {}) {
	const a = new Actor({ rand: () => 1 });
	a.setBase(IE.IE_INTOXICATION, intox);
	a.setBase(IE.IE_CON, con);
	a.services.gameData = {
		loadTable: (name) => {
			if (name !== "intoxcon") return null;
			if (!table) return null;
			return intoxTable(rate ?? 12);
		},
	};
	return a;
}

test("rate 12 gives the shipped 25 per hour: hour_sec 300 divided by min(100, rate)", () => {
	for (const hours of [1, 2]) {
		const a = actor();
		a.rest(hours, game());
		assert.equal(a.getBase(IE.IE_INTOXICATION), 100 - 25 * hours, `${hours} h at rate 12`);
	}
	// Seven hours ask for 175 from a pool of 100: IE_INTOXICATION is an unsigned stat_t, so
	// the additive subtract wraps instead of clamping at zero (Actor.cpp:9328).
	const long = actor();
	long.rest(7, game());
	assert.equal(long.getBase(IE.IE_INTOXICATION), (100 - 175) >>> 0);
	// The rate is read from the actor's current Constitution, as the decimal row label.
	const seen = [];
	const a = actor();
	a.setBase(IE.IE_CON, 16);
	a.services.gameData.loadTable = (name) =>
		name === "intoxcon"
			? {
					queryFieldSigned: (row) => {
						seen.push(row);
						return 12;
					},
				}
			: null;
	a.rest(1, game());
	assert.deepEqual(seen, ["16"]);
});

test("without intoxcon.2da the fallback is the same 25 per hour, not a zero detox", () => {
	const a = actor({ table: false });
	a.rest(2, game());
	assert.equal(a.getBase(IE.IE_INTOXICATION), 50);
});

test("another rate separates the two paths: 40 is trunc(300/40)=7 per hour, 200 clamps to 100", () => {
	const slow = actor({ rate: 40 });
	slow.rest(1, game());
	assert.equal(slow.getBase(IE.IE_INTOXICATION), 93, "300/40 = 7.5, truncated");
	const clamped = actor({ rate: 200 });
	clamped.rest(2, game());
	assert.equal(clamped.getBase(IE.IE_INTOXICATION), 94, "min(100, 200) = 100 → 3 per hour");
});

test("canary: a nonpositive rate falls back to 25/hour in the port (PRST-6)", () => {
	// Actor.cpp:9325–9326 divides by min(100, cell) with no guard: rate 0 is integer
	// division by zero, a negative rate makes detox negative and *raises* intoxication.
	// The port guards `rate > 0` and uses the 25/hour fallback; this assertion is its side
	// of the difference. A patch that reproduces upstream must flip this test.
	for (const rate of [0, -12]) {
		const a = actor({ rate });
		a.rest(2, game());
		assert.equal(a.getBase(IE.IE_INTOXICATION), 50, `rate ${rate} → the fallback`);
	}
});

test("eight hours clears fatigue and intoxication and stamps the rest timers", () => {
	const a = actor({ intox: 100 });
	a.setBase(IE.IE_FATIGUE, 40);
	const g = game();
	a.rest(8, g);
	assert.equal(a.getBase(IE.IE_INTOXICATION), 0);
	assert.equal(a.getBase(IE.IE_FATIGUE), 0);
	assert.equal(a.Timers.lastRested, g.gameTime);
	assert.equal(a.Timers.lastFatigueCheck, g.gameTime, "both stamps move together");
	// Below eight hours neither stamp moves (Actor.cpp:9317–9318: partial rest is not fatigue).
	const b = actor();
	b.rest(7, game());
	assert.equal(b.Timers.lastRested, 0);
});
