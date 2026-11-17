// Headless-Chromium probe for the zone-loader dropdown (apps/game #areas).
// Verifies the dropdown enumerates the game's areas, and selecting one reloads
// into that zone (?area= override). node scripts/probe-areas.mjs [url]
// SPDX-License-Identifier: GPL-2.0-or-later
import puppeteer from "puppeteer-core";

const URL = process.argv[2] ?? "http://127.0.0.1:8091/?game=/game";
const CHROME = "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome";
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const browser = await puppeteer.launch({
	executablePath: CHROME,
	headless: "new",
	args: ["--no-sandbox", "--window-size=1280,900"],
});
const page = await browser.newPage();
await page.setViewport({ width: 1280, height: 900 });
const errors = [];
page.on("pageerror", (e) => errors.push(String(e)));
const fail = (msg) => {
	console.error(`FAIL: ${msg}`);
	console.error("page errors:", errors.slice(0, 5));
	process.exitCode = 1;
};

await page.goto(URL, { waitUntil: "domcontentloaded" });
await page.waitForFunction("window.__grbBoot && window.__grbView", { timeout: 60000 });
await sleep(1500);

const initial = await page.evaluate(() => {
	const sel = document.getElementById("areas");
	return {
		count: sel.options.length,
		disabled: sel.disabled,
		value: sel.value,
		area: window.__grbBoot.game.getCurrentArea().getScriptName(),
		has0601: [...sel.options].some((o) => o.value === "AR0601"),
	};
});
console.log("initial:", JSON.stringify(initial));
if (initial.count < 50) fail("dropdown not populated with areas");
if (initial.disabled) fail("dropdown disabled after boot");
if (initial.value !== initial.area) fail("dropdown does not reflect the loaded area");
if (!initial.has0601) fail("AR0601 missing from the area list");

// select another zone -> the host reloads with ?area=AR0601
await page.select("#areas", "AR0601");
await page.waitForNavigation({ waitUntil: "domcontentloaded", timeout: 30000 }).catch(() => {});
await page.waitForFunction("window.__grbBoot && window.__grbView", { timeout: 60000 });
await sleep(2000);
const after = await page.evaluate(() => {
	const eng = window.__grbBoot;
	const map = eng.game.getCurrentArea();
	const pc = eng.game.pcs[0];
	const v = window.__grbView;
	return {
		url: location.search,
		area: map.getScriptName(),
		actors: map.actors.length,
		value: document.getElementById("areas").value,
		pcPos: pc ? [Math.round(pc.Pos.x), Math.round(pc.Pos.y)] : null,
		entrances: map.entrances?.length ?? 0,
		view: [Math.round(v.x), Math.round(v.y)],
	};
});
console.log("after:", JSON.stringify(after));
if (!after.url.includes("area=AR0601")) fail("reload did not carry ?area=AR0601");
if (after.area !== "AR0601") fail("engine did not load the selected zone");
if (after.value !== "AR0601") fail("dropdown does not reflect the new zone");
// the party must spawn inside the new area (entrance), not at AR0602's start coords
if (after.pcPos && (after.pcPos[0] < 0 || after.pcPos[1] < 0))
	fail("party spawned off-map in the new zone");

console.log("page errors:", errors.length ? errors.slice(0, 5) : "none");
if (errors.length) fail("page errors present");
await browser.close();
console.log(process.exitCode ? "AREAS PROBE FAILED" : "AREAS PROBE OK");
