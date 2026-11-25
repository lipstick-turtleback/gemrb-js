// Crop the live message pane during dialogue for pixel inspection.
//   node scripts/diag-pane-crop.mjs [port=8091] [area=AR0604] [out=diag-pane-crop.png]
// SPDX-License-Identifier: GPL-2.0-or-later
import puppeteer from "puppeteer-core";

const PORT = Number(process.argv[2] ?? 8091);
const AREA = process.argv[3] ?? "AR0604";
const OUT = process.argv[4] ?? "diag-pane-crop.png";
const CHROME = "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome";

const browser = await puppeteer.launch({
	executablePath: CHROME,
	headless: "new",
	args: ["--no-sandbox", "--window-size=1280,900"],
});
const page = await browser.newPage();
await page.setViewport({ width: 1280, height: 900 });
await page.goto(`http://127.0.0.1:${PORT}/?game=/game&debug=1&area=${AREA}`, {
	waitUntil: "domcontentloaded",
});
await page
	.waitForFunction("window.__grbBoot && window.__grbView", { timeout: 60000 })
	.catch(() => {});
await new Promise((r) => setTimeout(r, 7000));
const clip = await page.evaluate(() => {
	const w = window.__grbHud?.msgWin;
	if (!w) return null;
	return { x: w.frame.x, y: w.frame.y, width: w.frame.w, height: w.frame.h };
});
if (!clip) {
	console.log("no msgWin");
} else {
	await page.screenshot({ path: OUT, clip });
	console.log("crop", clip);
}
await browser.close();
