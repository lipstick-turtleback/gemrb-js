// SPDX-License-Identifier: GPL-2.0-or-later
// Standalone draft arithmetic only. See README.md for known GemRB differences.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const vectors = JSON.parse(readFileSync(new URL("./vectors.json", import.meta.url), "utf8"));
const clamp = (n, lo, hi) => Math.max(lo, Math.min(hi, n));
const evaluate = {
	diceSum: (rolls, b) => rolls.reduce((a, x) => a + x, b),
	hitPercent: (r) => 5 * clamp(21 - r, 1, 19),
	attackHit: (t, c, r) => r === 20 || (r !== 1 && r >= t - c),
	decodeAPR2: (n) => (n <= 5 ? 2 * n : 2 * (n - 6) + 1),
	wspatckAPR2: (n) => (n < 0 ? 2 * Math.abs(n) - 1 : 2 * n),
	sum: (...args) => args.reduce((a, x) => a + x, 0),
	criticalDamage: (d, c, p) => d * (c && !p ? 2 : 1),
	save: (r, t, b) => r + b >= t,
	mrReject: (r, m, eligible) => eligible && r < m,
	luckDie: (r, s, b) => clamp(r + b, 1, s),
	backstab: (d, m, s, c) => (d * m + s) * c,
	campaignTicks: (h) => 4500 * h,
	reputation: (r, d) => clamp(r + d, 1, 20),
};
let passed = 0;
for (const v of vectors) {
	assert.ok(evaluate[v.operation], `unknown operation ${v.operation}`);
	assert.deepEqual(evaluate[v.operation](...v.args), v.expected, v.id);
	passed++;
}
console.log(
	`${passed}/${vectors.length} candidate vectors passed; no BG2:EE oracle tests performed.`,
);
