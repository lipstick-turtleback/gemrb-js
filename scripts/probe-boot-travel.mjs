// Headless-Chromium area-travel probe for the apps/game host (boot-plan.md /
// authored-start-plan.md §4). Boots the real demo campaign (?game=/game, AR0602),
// opens the authored Door0601, clicks the Tran0601 exit, and verifies the host
// prefetches AR0601, the engine's ChangeMap enters it, the party lands at the
// authored entrance, and the host view swaps — then travels back to AR0602.
//   node scripts/probe-boot-travel.mjs [url=http://127.0.0.1:8091/?game=/game]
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
page.on("console", (m) => {
	const t = m.text();
	if (m.type() === "error" && !t.includes("404") && !t.includes("[Script]")) errors.push(t);
});
const fail = (msg) => {
	console.error(`FAIL: ${msg}`);
	console.error("page errors:", errors.slice(0, 5));
	process.exitCode = 1;
};

await page.goto(URL, { waitUntil: "domcontentloaded" });
await page.waitForFunction("window.__grbBoot && window.__grbView", { timeout: 60000 });
// Detach the AR0602 intro script (it PlayDeads the captured party — authentic, but
// chaos for a deterministic travel test) and clear intro actions.
await page.evaluate(() => {
	const eng = window.__grbBoot;
	eng.game.getCurrentArea()?.Scripts.fill(null);
	for (const pc of eng.game.pcs) pc.clearActions();
});
await sleep(3500); // area compose + sprite prefetch

const boot = await page.evaluate(() => ({
	area: window.__grbBoot.game.currentArea,
	pcs: window.__grbBoot.game.pcs.length,
	status: document.getElementById("status").textContent,
}));
console.log("boot:", JSON.stringify(boot));
if (boot.area.toUpperCase() !== "AR0602") fail(`expected AR0602 start, got ${boot.area}`);

// Open the authored door and click the exit: UseExit on the selected PC + stand in
// the region. The host's travel-unavailable seam prefetches AR0601 automatically.
const clicked = await page.evaluate(() => {
	const eng = window.__grbBoot;
	const map = eng.game.getCurrentArea();
	const door = map.tileMap.getDoor("Door0601");
	const exit = map.tileMap.getInfoPoint("Tran0601");
	if (!door || !exit) return { ok: false, why: "door/exit missing" };
	door.setDoorOpen(true, false, 0, false);
	const pc = eng.game.pcs[0];
	eng.game.selectActor(pc, true);
	pc.setPos({ x: exit.BBox.x + exit.BBox.w / 2, y: exit.BBox.y + exit.BBox.h / 2 }, true);
	pc.useExit(exit.getGlobalID());
	return { ok: true, destination: exit.Destination, entrance: exit.EntranceName };
});
console.log("exit:", JSON.stringify(clicked));
if (!clicked.ok) fail(clicked.why);

// Wait for the engine to enter AR0601 (host prefetch + ChangeMap + view swap).
await page
	.waitForFunction("window.__grbBoot.game.currentArea.toUpperCase() === 'AR0601'", {
		timeout: 30000,
	})
	.catch(() => fail("never entered AR0601"));
await sleep(2500); // let the host swap the floor/sprites

const arrived = await page.evaluate(() => {
	const eng = window.__grbBoot;
	const map = eng.game.getCurrentArea();
	const pc = eng.game.pcs[0];
	const entrance = map.getEntrance("Exit0602");
	return {
		area: eng.game.currentArea,
		pcArea: pc.AreaName,
		pcOnMap: pc.getCurrentArea() === map,
		entrance: entrance ? { x: entrance.pos.x, y: entrance.pos.y } : null,
		pos: { x: pc.Pos.x, y: pc.Pos.y },
		status: document.getElementById("status").textContent,
		actors: map.actors.length,
	};
});
console.log("arrived:", JSON.stringify(arrived));
if (arrived.area.toUpperCase() !== "AR0601") fail("currentArea not AR0601");
if (!arrived.pcOnMap || arrived.pcArea.toUpperCase() !== "AR0601") fail("PC did not transfer");
if (!arrived.status.includes("AR0601")) fail(`host view did not swap: ${arrived.status}`);
if (arrived.entrance) {
	const d = Math.hypot(arrived.pos.x - arrived.entrance.x, arrived.pos.y - arrived.entrance.y);
	if (d > 64) fail(`PC landed ${d.toFixed(0)}px from the authored entrance`);
}
await page.screenshot({ path: "grb-tmp/travel-ar0601.png" });

// Travel back: AR0601 Tran0602 -> AR0602 (no linked door).
await page.evaluate(() => {
	const eng = window.__grbBoot;
	const map = eng.game.getCurrentArea();
	const back = map.tileMap.getInfoPoint("Tran0602");
	const pc = eng.game.pcs[0];
	pc.setPos({ x: back.BBox.x + back.BBox.w / 2, y: back.BBox.y + back.BBox.h / 2 }, true);
	pc.useExit(back.getGlobalID());
});
await page
	.waitForFunction("window.__grbBoot.game.currentArea.toUpperCase() === 'AR0602'", {
		timeout: 30000,
	})
	.catch(() => fail("never returned to AR0602"));
await sleep(2000);
const home = await page.evaluate(() => ({
	area: window.__grbBoot.game.currentArea,
	status: document.getElementById("status").textContent,
}));
console.log("returned:", JSON.stringify(home));
if (home.area.toUpperCase() !== "AR0602") fail("did not return to AR0602");
if (!home.status.includes("AR0602")) fail(`host view did not swap back: ${home.status}`);
await page.screenshot({ path: "grb-tmp/travel-ar0602.png" });

if (errors.length) fail(`page errors: ${errors.slice(0, 3).join(" | ")}`);
if (!process.exitCode)
	console.log("PASS: first-region travel AR0602 <-> AR0601 works in the browser");
await browser.close();
