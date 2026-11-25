// Live check: the authored CHU pages open on the fixed 1024×768 frame and close
// again; window stack + engine logs are reported. Chrome-only probe.
// SPDX-License-Identifier: GPL-2.0-or-later
import puppeteer from "puppeteer-core";

const URL = "http://127.0.0.1:8091/?game=/game&debug=1&area=AR0604";
const browser = await puppeteer.launch({
	executablePath: "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
	args: ["--no-sandbox", "--window-size=1280,900"],
});
const page = await browser.newPage();
await page.setViewport({ width: 1280, height: 900 });
const log = [];
page.on("console", (m) => {
	const t = m.text();
	if (/ERROR|WARN|LoadWindow|no |missing|fail|GUI/i.test(t)) log.push(t.slice(0, 160));
});
await page.goto(URL, { waitUntil: "domcontentloaded" });
await new Promise((r) => setTimeout(r, 4000));

const stack = () =>
	page.evaluate(() =>
		(window.__grbHud?.manager?.windows ?? []).map(
			(w) =>
				`${w.scriptingId ?? w.id}:${w.isVisible?.()}@${w.frame.x},${w.frame.y},${w.frame.w},${w.frame.h}`,
		),
	);

console.log("base:", JSON.stringify(await stack()));

for (const [key, label] of [
	["i", "Inventory"],
	["r", "Records"],
	["j", "Journal"],
	["m", "Map"],
]) {
	await page.keyboard.press(key);
	await new Promise((r) => setTimeout(r, 900));
	console.log(`${label} after '${key}':`, JSON.stringify(await stack()));
	await page.screenshot({ path: `diag-page-${label.toLowerCase()}.png` });
	// Close via the same key (toggle law in CommonWindow/GUI pages) or Escape.
	await page.keyboard.press("Escape");
	await new Promise((r) => setTimeout(r, 700));
	console.log(`${label} closed:`, JSON.stringify(await stack()));
}

console.log("log tail:", JSON.stringify(log.slice(-14), null, 1));
await browser.close();
