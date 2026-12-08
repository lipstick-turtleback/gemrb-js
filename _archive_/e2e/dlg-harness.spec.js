// SPDX-License-Identifier: GPL-2.0-or-later
// Dialog harness e2e (apps/web/dlg-harness.{html,js}): boots the real KEY'd
// install in the browser, lists the dialogs an area's actors reference,
// decodes them, and resolves TLK text. The ?dlg= deep link must add a
// dialog even for areas that reference none (mephit lair AR0601).
// Requires GRB_DEV_GAME (dev server).
import { expect, test } from "@playwright/test";

test.describe("dialog harness", () => {
	test("area-referenced dialogs decode and resolve TLK text (AR0700 → HAQUATG) @smoke", async ({
		page,
	}) => {
		test.setTimeout(180_000);
		await page.goto("/dlg-harness.html?game=/game&area=AR0700");
		await expect(page.locator("#status")).toContainText(/^ready /, { timeout: 150_000 });

		const h = await page.evaluate(() => window.__grbDlgHarness);
		expect(h.ready).toBe(true);
		expect(h.area).toBe("AR0700");
		expect(h.totals.dialogs).toBeGreaterThanOrEqual(1);
		expect(h.totals.errors).toBe(0);
		expect(h.totals.states).toBeGreaterThanOrEqual(1);
		expect(h.totals.transitions).toBeGreaterThanOrEqual(1);
		// dialog.tlk is mounted by the dev server: at least one line resolved.
		expect(h.totals.tlkFound).toBeGreaterThan(0);
		expect(h.dialogs.some((d) => d.name === "HAQUATG" && !d.error)).toBe(true);
		await expect(page.locator("#summary")).toContainText("dialog(s)");
		await expect(page.locator("#summary")).toContainText("no decode errors");
		await page.screenshot({ path: "e2e/artifacts/dlg-harness.png", fullPage: true });
	});

	test("?dlg= deep link loads a dialog in an area that references none (AR0601)", async ({
		page,
	}) => {
		test.setTimeout(180_000);
		await page.goto("/dlg-harness.html?game=/game&area=AR0601&dlg=HAQUATG");
		await expect(page.locator("#status")).toContainText(/^ready /, { timeout: 150_000 });

		const h = await page.evaluate(() => window.__grbDlgHarness);
		expect(h.totals.dialogs).toBe(1);
		expect(h.totals.errors).toBe(0);
		expect(h.dialogs[0]?.name).toBe("HAQUATG");
	});
});
