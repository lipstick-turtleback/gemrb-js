import { expect, test } from "@playwright/test";

// Renders a real KEY'd area in the browser and reads pixels back out of the
// canvas, so "it rendered" is an assertion, not a vibe. Requires the BG2 demo
// at _blobs_/bg2-demo/game (see scripts/extract-bg2-demo.sh); the dev server
// mounts it under /game (GRB_DEV_GAME) and ?game=… bypasses the folder picker.

/** Coarse readback of what the viewer painted. */
async function canvasStats(page) {
	return page.evaluate(() => {
		const c = document.getElementById("view");
		const g = c.getContext("2d", { willReadFrequently: true });
		const { data } = g.getImageData(0, 0, c.width, c.height);
		const colors = new Set();
		let hash = 0;
		let sampled = 0;
		const stride = Math.max(1, Math.floor(c.width / 220));
		for (let y = 0; y < c.height; y += stride) {
			for (let x = 0; x < c.width; x += stride) {
				const i = (y * c.width + x) * 4;
				colors.add(((data[i] << 16) | (data[i + 1] << 8) | data[i + 2]) >>> 0);
				hash = (hash + i * data[i] + data[i + 1] * 7 + data[i + 2] * 13) >>> 0;
				sampled++;
			}
		}
		return { distinct: colors.size, hash, sampled, width: c.width, height: c.height };
	});
}

const AR0601 = "AR0601"; // chitin.key stores resRefs upper case

test.describe("area viewer against the real BG2 demo install", () => {
	test("boots over HTTP and paints AR0601 tile pixels", async ({ page }) => {
		await page.goto(`/?game=/game&area=${AR0601}`);
		// The loadArea success line: "AR0601: 2560×1920px — …ms".
		await expect(page.locator("#status")).toContainText(/ar0601: \d+×\d+px/i, {
			timeout: 60_000,
		});
		await expect(page.locator("#status")).not.toHaveClass(/error/);

		const stats = await canvasStats(page);
		expect(stats.width).toBeGreaterThan(0);
		// Tileset pixels give hundreds of distinct colours; a blank/placeholder
		// canvas shows up as a handful.
		expect(stats.distinct).toBeGreaterThanOrEqual(32);
		await page.screenshot({ path: "e2e/artifacts/ar0601.png" });
	});

	test("dropdown lists only areas this install can actually render", async ({ page }) => {
		await page.goto("/?game=/game");
		await expect(page.locator("#areas")).toBeEnabled({ timeout: 60_000 });
		const first = page.locator("#areas option").first();
		await expect(first).toContainText(/\d+ renderable areas/);
		const options = await page.locator("#areas option").allTextContents();
		const areas = options.filter((t) => !t.startsWith("—"));
		expect(areas.length).toBeGreaterThan(0);
		expect(areas.map((a) => a.toLowerCase())).toContain(AR0601.toLowerCase());
	});

	test("walk sim ticks and the moving player repaints the canvas", async ({ page }) => {
		await page.goto(`/?game=/game&area=${AR0601}`);
		await expect(page.locator("#status")).toContainText(/ar0601: \d+×\d+px/i, {
			timeout: 60_000,
		});
		// walk sim becomes available only when the area's searchmap loaded
		await expect(page.locator("#walkwrap")).toBeVisible();
		await page.check("#walk");

		// Click the middle of the viewport as a walk order; main.js reports the
		// world target and tick counter in the status line.
		const box = await page.locator("#view").boundingBox();
		await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
		await expect(page.locator("#status")).toContainText(/walking → .*ticks \d+/i, {
			timeout: 10_000,
		});
		const before = await canvasStats(page);
		await page.waitForTimeout(3000); // 10 Hz world ticks; ~30-45 px/tick
		await expect(page.locator("#status")).toContainText(/ticks \d+/i);
		const after = await canvasStats(page);
		// Either hash differs (player + camera repainted) — the canvas is live.
		expect([before.hash !== after.hash, before.distinct > 0 && after.distinct > 0]).toEqual([
			true,
			true,
		]);
	});
});
