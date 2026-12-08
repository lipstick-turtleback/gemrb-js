// SPDX-License-Identifier: GPL-2.0-or-later
import { expect, test } from "@playwright/test";

// Creature animation harness e2e (apps/web/anim-harness.{html,js}): boots the
// real KEY'd install in the browser, decodes every cycle block × orientation
// of representative creature body BAMs background-free, and asserts the
// layout/stance facts the sprites.js law must produce. Proves the ONE_FILE
// block table + orientation folding against real demo art (see
// docs/engine/specs/actor-animations.md). Requires GRB_DEV_GAME (dev server).

/** Creatures that exist in the demo bundle; families from the layout probe. */
const EXPECTED = [
	{ resRef: "MOGMG1", cycles: 48, orientations: 16, blocks: 3 },
	{ resRef: "MOTYG1", cycles: 54, orientations: 9, blocks: 6 },
	{ resRef: "MOTYG2", cycles: 63, orientations: 9, blocks: 7 },
	{ resRef: "MRAVG1", cycles: 54, orientations: 9, blocks: 6 },
	{ resRef: "MEAEG1", cycles: 54, orientations: 9, blocks: 6 },
	{ resRef: "MFIEG1", cycles: 54, orientations: 9, blocks: 6 },
	{ resRef: "MSIRG1", cycles: 48, orientations: 16, blocks: 3 },
	{ resRef: "MMSTG1", cycles: 1, orientations: 1, blocks: 1 },
	{ resRef: "MOGMG2", cycles: 24, orientations: 8, blocks: 3 },
];

test.describe("creature animation harness", () => {
	test("renders every representative creature sheet with sane layouts @smoke", async ({ page }) => {
		test.setTimeout(180_000); // ~15 creatures × several hundred frame decodes
		const logs = [];
		page.on("console", (m) => logs.push(m.text()));
		await page.goto("/anim-harness.html?game=/game");
		await expect(page.locator("#status")).toContainText(/^done:/, { timeout: 150_000 });

		const harness = await page.evaluate(() => window.__grbAnimHarness);
		expect(harness.error, `harness boot failed: ${harness.error ?? ""}`).toBeUndefined();
		expect(harness.ready).toBe(true);
		expect(harness.stats.total).toBeGreaterThanOrEqual(EXPECTED.length);
		expect(harness.stats.failed).toBe(0);

		for (const { resRef, cycles, orientations, blocks } of EXPECTED) {
			const info = harness.creatures[resRef];
			expect(info, `${resRef} missing from harness results`).toBeTruthy();
			expect(info.cycles, `${resRef} cycle count`).toBe(cycles);
			expect(info.orientations, `${resRef} orientation count`).toBe(orientations);
			expect(info.blocks, `${resRef} stance-block count`).toBe(blocks);
			// At least one stance block must hold real art — this is the bug
			// this harness caught before the fix: art was being read from the
			// wrong block. MOTYG2 stores art only in block 0 (empty idle
			// placeholders); the engine's art fallback in cycleForStance
			// (sprites.js, demo deviation) keeps such monsters visible.
			expect(
				info.blockArt.some((row) => row.some(Boolean)),
				`${resRef} must ship art in some stance block`,
			).toBe(true);
			// Sparse families (MFIEG1 placeholders) still decode ≥ 1 real frame.
			expect(info.realFrames, `${resRef} decoded real frames`).toBeGreaterThan(0);
		}
		// Nothing may warn/error while drawing real art.
		expect(logs.filter((t) => /\bERROR\b|\bWARNING\b/.test(t))).toEqual([]);

		await page.screenshot({ path: "e2e/artifacts/anim-harness.png", fullPage: true });
	});
});
