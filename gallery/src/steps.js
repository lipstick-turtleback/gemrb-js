// SPDX-License-Identifier: GPL-2.0-or-later
// What the steps of a scene do on the open page.

import { GFFlags } from "@gemrb-js/engine";

/** Stop the game as it is, in colour: a paused world is grey, by a feature of the Enhanced Edition. */
async function hold(page) {
	await page.evaluate((grey) => {
		window.__grbBoot.setPause(true, { forced: true, quiet: true });
		const area = window.__grbBoot.game.getCurrentArea();
		const { services } = area;
		const { drawMap } = area;
		const { hasFeature } = services;
		let drawing = false;
		area.drawMap = function (...args) {
			drawing = true;
			try {
				return drawMap.apply(this, args);
			} finally {
				drawing = false;
			}
		};
		services.hasFeature = function (feature) {
			return !(drawing && feature === grey) && hasFeature.call(this, feature);
		};
	}, GFFlags.HAS_EE_EFFECTS);
	await page.waitForTimeout(800);
}

/** Use the page's own switches and lists, by their id. */
async function setOnPage(page, wanted) {
	await page.evaluate((entries) => {
		for (const [id, value] of entries) {
			const el = document.getElementById(id);
			if (!el) throw new Error(`the page has no #${id}`);
			if (el.type === "checkbox") el.checked = value;
			else el.value = value;
			el.dispatchEvent(new Event("change"));
		}
	}, Object.entries(wanted));
	await page.waitForTimeout(600);
}

/** Run one step of a scene on the open page. */
export async function runStep(page, step) {
	const [[verb, value]] = Object.entries(step);
	const toPage = ([x, y]) =>
		page.evaluate(
			([gx, gy]) => {
				const box = document.getElementById("view").getBoundingClientRect();
				const { w, h } = window.__grbHud.manager.screen;
				return [box.left + (gx * box.width) / w, box.top + (gy * box.height) / h];
			},
			[x, y],
		);
	if (verb === "wait") return page.waitForTimeout(value);
	if (verb === "hold") return hold(page);
	if (verb === "set") return setOnPage(page, value);
	if (verb === "key") await page.keyboard.press(value);
	else if (verb === "click") await page.mouse.click(...(await toPage(value)));
	else if (verb === "mouse") await page.mouse.move(...(await toPage(value)));
	else if (verb === "press") {
		const at = await page.evaluate((label) => {
			const { manager } = window.__grbHud;
			const modal = manager.modalWindow();
			for (const win of modal ? [modal] : manager.windows)
				for (const c of win.controls) {
					const text = String(c.text ?? "").replace(/\s+/g, " ");
					if (!c.isVisible() || text.toLowerCase() !== label.toLowerCase()) continue;
					const p = c.convertPointToScreen({
						x: Math.trunc(c.frame.w / 2),
						y: Math.trunc(c.frame.h / 2),
					});
					return [p.x, p.y];
				}
			return null;
		}, value);
		if (!at) throw new Error(`no visible button '${value}'`);
		await page.mouse.click(...(await toPage(at)));
	} else
		await page.evaluate(
			([name, arg]) => {
				const { game } = window.__grbBoot;
				const gc = window.__grbControl;
				const area = game.getCurrentArea();
				if (name === "explore") area.fillExplored(true);
				else if (name === "pause") window.__grbBoot.setPause(arg, { forced: true, quiet: true });
				else if (name === "reveal") gc.tabReveal = arg;
				else if (name === "center") {
					const { x, y } = game.pcs[0].Pos;
					gc.moveViewportTo({ x: x + arg[0], y: y + arg[1] }, true, 0);
				} else if (name === "select") {
					const pcs = arg === "all" ? game.pcs : [game.pcs[arg]];
					game.selectActor(null, false, 0);
					for (const pc of pcs) game.selectActor(pc, true, 0);
				} else if (name === "close") window.__grbHud.manager.modalWindow()?.close();
				else if (name === "hush") {
					gc.services.dialogHandler.endDialog();
					for (const actor of area.actors) actor.clearActions(0);
				} else if (name === "act") {
					const action = window.__grbBoot.guiScriptSvc().gs.generateAction(arg.do);
					if (!action) throw new Error(`the script action does not parse: ${arg.do}`);
					const { by = 0 } = arg;
					const actor = Number.isInteger(by)
						? game.pcs[by]
						: area.actors.find((a) => a.getScriptName().toLowerCase() === by);
					if (!actor) throw new Error(`nobody here is '${by}'`);
					if (arg.now) actor.clearActions(0);
					actor.addAction(action);
				}
			},
			[verb, value],
		);
	await page.waitForTimeout(600);
}
