// SPDX-License-Identifier: GPL-2.0-or-later
// Browser TimeService with an injectable clock — no real DOM needed. (The DOM key
// translation that lived beside it was retired with the host input fallback, r2324 HIN-2.)

import assert from "node:assert/strict";
import test from "node:test";
import { createTimeService } from "../src/time.js";

test("TimeService: now/schedule/cancel delegate to the injected clock", () => {
	let t = 100;
	const scheduled = [];
	const svc = createTimeService({
		now: () => t,
		setTimeout: (cb, ms) => {
			scheduled.push({ cb, ms });
			return scheduled.length;
		},
		clearTimeout: (id) => {
			scheduled[id - 1] = null;
		},
	});
	assert.equal(svc.now(), 100);
	t = 250;
	assert.equal(svc.now(), 250);
	const id = svc.schedule(() => {}, 16);
	assert.equal(scheduled[0].ms, 16);
	svc.cancel(id);
	assert.equal(scheduled[0], null);
});
