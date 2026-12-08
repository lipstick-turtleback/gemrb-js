// SPDX-License-Identifier: GPL-2.0-or-later
import { expect, test } from "@playwright/test";

test("HUD selects the party and stops only selected interruptible orders @smoke", async ({
	page,
}) => {
	await page.goto("/?game=/game&area=AR0601");
	await page.waitForFunction(() => Boolean(window.__grbSim?.pc));
	const pause = page.getByRole("button", { name: "Pause game" });
	await pause.click();
	await expect(pause).toHaveAttribute("aria-pressed", "true");

	await page.evaluate(() => {
		const { game, map, pc } = window.__grbSim;
		const companion = map.actors.find((actor) => actor !== pc && actor.hp > 0);
		game.joinParty(companion);
		for (const actor of [pc, companion]) {
			actor.movable.destination = { ...actor.pos };
			actor.currentAction = { interruptible: true };
		}
	});
	const stop = page.getByRole("button", { name: "Stop", exact: true });
	const selectAll = page.getByRole("button", { name: "Select all", exact: true });
	const selected = page.locator('#party-dock .grb-party-slot[aria-pressed="true"]');
	const orders = () =>
		page.evaluate(() =>
			window.__grbSim.game.party.map((actor) => [
				Boolean(actor.movable.destination),
				Boolean(actor.currentAction),
			]),
		);

	await expect(selected).toHaveCount(1);
	await stop.click();
	expect(await orders()).toEqual([
		[false, false],
		[true, true],
	]);

	await selectAll.click();
	await expect(selected).toHaveCount(2);
	await expect(selectAll).toBeDisabled();
	await expect(page.locator("#action-dock .grb-dock-use")).toHaveCount(0);

	await page.evaluate(() => window.__grbSim.game.party[1].noInterrupt());
	await stop.click();
	expect(await orders()).toEqual([
		[false, false],
		[true, true],
	]);

	await page.evaluate(() => window.__grbSim.game.party[1].interrupt());
	await stop.click();
	expect(await orders()).toEqual([
		[false, false],
		[false, false],
	]);

	await page.setViewportSize({ width: 640, height: 800 });
	await expect(stop).toBeInViewport();
	await pause.click();
	await expect(pause).toHaveAttribute("aria-pressed", "false");
});
