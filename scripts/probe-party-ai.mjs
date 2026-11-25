// Live check: the portrait-pane Party AI button (GUIW10 window 1 control 6)
// toggles CS_PARTY_AI through MenuWindow.AIPress and greys NPC scripts.
// SPDX-License-Identifier: GPL-2.0-or-later
import puppeteer from "puppeteer-core";

const browser = await puppeteer.launch({
	executablePath: "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
	args: ["--no-sandbox", "--window-size=1280,900"],
});
const page = await browser.newPage();
await page.setViewport({ width: 1280, height: 900 });
const log = [];
page.on("console", (m) => {
	if (/AI|ERROR|WARN|button|keymap|Toggle/i.test(m.text())) log.push(m.text().slice(0, 140));
});
await page.goto("http://127.0.0.1:8091/?game=/game&debug=1&area=AR0604", {
	waitUntil: "domcontentloaded",
});
await new Promise((r) => setTimeout(r, 5000));

const info = await page.evaluate(() => {
	const win = window.__grbHud?.partyWin;
	const btn = win?.getControl?.(6);
	if (!btn || !win) return null;
	const mgr = window.__grbHud.manager;
	const pos = {
		x: win.frame.x + btn.frame.x + Math.floor(btn.frame.w / 2),
		y: win.frame.y + btn.frame.y + Math.floor(btn.frame.h / 2),
	};
	const before = window.__grbBoot.game.controlStatus & 1;
	const stateBefore = btn.state;
	mgr.dispatchEvent({ type: 2, pos }); // MouseDown (EventType 2)
	mgr.dispatchEvent({ type: 1, pos }); // MouseUp
	const after = window.__grbBoot.game.controlStatus & 1;
	return {
		pos,
		flags: { before, after },
		state: { before: stateBefore, after: btn.state },
		supports: btn.supportsAction?.(0) ?? null,
		varAI: window.__grbBoot.guiscript?.getVar?.("AI") ?? null,
	};
});
console.log("ai click:", JSON.stringify(info));
await new Promise((r) => setTimeout(r, 600));
await page.screenshot({ path: "diag-ai-click.png" });
console.log("log tail:", JSON.stringify(log.slice(-6), null, 1));
await browser.close();
