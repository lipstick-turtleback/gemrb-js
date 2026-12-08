// SPDX-License-Identifier: GPL-2.0-or-later
import { expect, test } from "@playwright/test";

// Script harness e2e (apps/web/scripts-harness.{html,js}): boots the real
// KEY'd install in the browser, decodes every compiled BCS an area references
// (area script + ARE actor overrides + CRE script slots) and prints each
// trigger/action id resolved through TRIGGER.ids / ACTION.ids. Asserts the
// decode/resolve facts: everything referenced exists and parses, names come
// back from the ids tables, unknown ids are reported, nothing errors.
// Requires GRB_DEV_GAME (dev server).

test.describe("script harness", () => {
	test("decodes every BCS referenced by AR0601 with id-resolution stats @smoke", async ({
		page,
	}) => {
		test.setTimeout(180_000);
		await page.goto("/scripts-harness.html?game=/game&area=AR0601");
		await expect(page.locator("#status")).toContainText(/^ready /, { timeout: 150_000 });

		const h = await page.evaluate(() => window.__grbScriptsHarness);
		expect(h.ready).toBe(true);
		expect(h.area).toBe("AR0601");
		// AR0601 ships ~12 scripted actors; scripts are shared, so fewer files.
		expect(h.totals.scripts, "scripts referenced by AR0601").toBeGreaterThanOrEqual(5);
		expect(h.totals.blocks, "total response blocks").toBeGreaterThanOrEqual(10);
		expect(h.totals.errors, "every referenced .bcs must exist and parse").toBe(0);
		// TRIGGER.ids/ACTION.ids must be loaded and resolve real ids…
		expect(h.totals.triggersKnown, "resolved trigger occurrences").toBeGreaterThan(0);
		expect(h.totals.actionsKnown, "resolved action occurrences").toBeGreaterThan(0);
		// …and the unknown tallies must be consistent with the totals.
		expect(h.totals.triggers).toBeGreaterThanOrEqual(h.totals.triggersKnown);
		expect(h.totals.actions).toBeGreaterThanOrEqual(h.totals.actionsKnown);
		const unkT = h.totals.unknownTriggers.reduce((n, [, c]) => n + c, 0);
		expect(h.totals.triggers - h.totals.triggersKnown).toBe(unkT);

		// The window itself: summary line + at least one expanded block table.
		await expect(page.locator("#summary")).toContainText(/triggers resolved/);
		expect(await page.locator("#out details").count()).toBeGreaterThanOrEqual(h.totals.scripts);

		await page.screenshot({ path: "e2e/artifacts/scripts-harness.png", fullPage: true });
	});
});
