// Diagnose an area's boot/rendering: capture console warnings/errors (incl. the
// [grb] missing-resource diagnostics), view state, and a screenshot.
// node scripts/diag-area.mjs AR0603 [url]
// SPDX-License-Identifier: GPL-2.0-or-later
import puppeteer from "puppeteer-core";

const AREA = process.argv[2] ?? "AR0603";
const NOFOG = process.argv[3] === "nofog";
const URL = `http://127.0.0.1:8091/?game=/game&area=${AREA}${NOFOG ? "&nofog=1" : ""}`;
const CHROME = "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome";
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const browser = await puppeteer.launch({
	executablePath: CHROME,
	headless: "new",
	args: ["--no-sandbox", "--window-size=1280,900"],
});
const page = await browser.newPage();
await page.setViewport({ width: 1280, height: 900 });
const warnings = [];
const errors = [];
page.on("console", (m) => {
	const t = m.text();
	if (m.type() === "warning" || t.includes("[grb]")) warnings.push(t);
	if (m.type() === "error" && !t.includes("404")) errors.push(t);
});
page.on("pageerror", (e) => errors.push(String(e)));
await page.goto(URL, { waitUntil: "domcontentloaded" });
await page
	.waitForFunction("window.__grbBoot && window.__grbView", { timeout: 60000 })
	.catch(() => {});
await sleep(3000);
const state = await page
	.evaluate(() => {
		const eng = window.__grbBoot;
		const map = eng?.game?.getCurrentArea();
		const v = window.__grbView;
		const pc = eng?.game?.pcs?.[0];
		return {
			area: map?.getScriptName?.(),
			actors: map?.actors?.length,
			pcs: eng?.game?.pcs?.length,
			pcPos: pc ? [Math.round(pc.Pos.x), Math.round(pc.Pos.y)] : null,
			view: v ? [Math.round(v.x), Math.round(v.y), v.zoom] : null,
			highlight: document.getElementById("highlight")?.checked,
		};
	})
	.catch((e) => ({ evalError: String(e) }));
console.log("STATE:", JSON.stringify(state));
const uniq = [...new Set(warnings)];
console.log("WARNINGS (" + uniq.length + " unique):");
for (const w of uniq.slice(0, 30)) console.log("  " + w.slice(0, 140));
console.log("ERRORS (" + errors.length + "):");
for (const e of [...new Set(errors)].slice(0, 10)) console.log("  " + e.slice(0, 160));
await page.screenshot({ path: `diag-${AREA}.png` });
console.log("screenshot: diag-" + AREA + ".png");
await browser.close();
