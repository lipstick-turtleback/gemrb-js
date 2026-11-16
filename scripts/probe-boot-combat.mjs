// Headless-Chromium boot + combat probe for the apps/game host (boot-plan.md).
// Boots the real demo (?game=/game), checks the party/area/sprites, then drives a
// real click-attack on a creature placed beside the fighter and verifies the hit
// chain lands damage, the combat log emits, and death finalizes (STATE_DEAD).
//   node scripts/probe-boot-combat.mjs [url=http://127.0.0.1:8091/?game=/game]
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
	// benign noise: missing favicon/optional resources, and the IDS synonym
	// collision warnings the script table builder logs (upstream GemRB too).
	if (m.type() === "error" && !t.includes("404") && !t.includes("[Script]")) errors.push(t);
});

const fail = (msg) => {
	console.error(`FAIL: ${msg}`);
	console.error("page errors:", errors.slice(0, 5));
	process.exitCode = 1;
};

await page.goto(URL, { waitUntil: "domcontentloaded" });
// boot: engine handle + party + sprites
await page.waitForFunction("window.__grbBoot && window.__grbView", { timeout: 60000 });
await sleep(4000); // area compose + sprite prefetch

const bootState = await page.evaluate(() => {
	const eng = window.__grbBoot;
	const map = eng.game.getCurrentArea();
	return {
		area: eng.game.currentArea,
		pcs: eng.game.pcs.length,
		actors: map?.actors.length ?? 0,
		fighterWeapon: eng.game.pcs[0]?.weaponInfo?.[0]?.extHeader?.AttackType ?? null,
		status: document.getElementById("status").textContent,
	};
});
console.log("boot:", JSON.stringify(bootState));
if (bootState.pcs !== 3) fail(`expected 3 PCs in game.pcs, got ${bootState.pcs}`);
if (!bootState.area) fail("no current area");
if (bootState.fighterWeapon !== 1) fail("fighter has no melee weapon header");

// Place a mephit beside the fighter (deterministic target) and click it.
const target = await page.evaluate(async () => {
	const eng = window.__grbBoot;
	const map = eng.game.getCurrentArea();
	const pc = eng.game.pcs[0];
	await eng.cache.prefetchCreature("MEPFIR01");
	const foe = eng.gameData.getCreature("MEPFIR01");
	foe.setPos({ x: pc.Pos.x + 24, y: pc.Pos.y }, true);
	map.addActor(foe, true);
	foe.BaseStats[234] = 255; // IE_EA = EA_ENEMY
	foe.Modified[234] = 255;
	foe.InternalFlags |= 0x10000 | 0x40000; // IF.ACTIVE | IF.VISIBLE
	// screen coords for the click (canvas CSS pixels)
	const cv = document.getElementById("view");
	const rect = cv.getBoundingClientRect();
	const v = window.__grbView;
	const sx = ((foe.Pos.x - v.x) * v.zoom * rect.width) / cv.width + rect.left;
	const sy = ((foe.Pos.y - v.y) * v.zoom * rect.height) / cv.height + rect.top;
	return { id: foe.getGlobalID(), hp: foe.getStat(0), sx, sy };
});
console.log("target:", JSON.stringify(target));
await page.mouse.click(target.sx, target.sy);

// wait for the attack to land (initiative can delay the first swing ~100 ticks)
let combat = null;
for (let i = 0; i < 60; i++) {
	await sleep(500);
	combat = await page.evaluate((id) => {
		const eng = window.__grbBoot;
		const map = eng.game.getCurrentArea();
		const foe = map.getActorByGlobalID(id);
		const log = document.getElementById("combatlog");
		return {
			hp: foe?.getStat(0) ?? null,
			dead: Boolean(foe?.getStat(206) & 0x800), // IE_STATE_ID & STATE_DEAD
			lastDamage: foe?.LastDamage ?? 0,
			logLines: log ? log.textContent : "",
			logVisible: log ? log.style.display : "",
		};
	}, target.id);
	if (combat.hp < target.hp || combat.dead) break;
}
console.log("combat:", JSON.stringify(combat));
if (!(combat.hp < target.hp || combat.dead)) fail("no damage landed after click-attack");
if (!combat.logLines.includes("=")) fail("no to-hit roll log displayed");

// keep fighting until the mephit dies (1-HP would be faster, but this is a real fight)
let death = null;
for (let i = 0; i < 120; i++) {
	await sleep(500);
	death = await page.evaluate((id) => {
		const eng = window.__grbBoot;
		const foe = eng.game.getCurrentArea().getActorByGlobalID(id);
		return {
			hp: foe?.getStat(0) ?? null,
			dead: Boolean(foe?.getStat(206) & 0x800),
			reallyDied: Boolean(foe?.InternalFlags & 8),
		};
	}, target.id);
	if (death.dead) break;
	// re-click to keep the attack command fresh (the mephit fights back)
	await page.mouse.click(target.sx, target.sy);
}
console.log("death:", JSON.stringify(death));
if (!death.dead) fail("mephit did not die (STATE_DEAD never set)");

// movement still works: click the floor and check the fighter walks
const move = await page.evaluate(() => {
	const eng = window.__grbBoot;
	const pc = eng.game.pcs[0];
	const cv = document.getElementById("view");
	const rect = cv.getBoundingClientRect();
	const v = window.__grbView;
	const dest = { x: pc.Pos.x + 120, y: pc.Pos.y + 80 };
	const sx = ((dest.x - v.x) * v.zoom * rect.width) / cv.width + rect.left;
	const sy = ((dest.y - v.y) * v.zoom * rect.height) / cv.height + rect.top;
	return { x0: pc.Pos.x, y0: pc.Pos.y, sx, sy };
});
await page.mouse.click(move.sx, move.sy);
await sleep(3000);
const moved = await page.evaluate(() => {
	const pc = window.__grbBoot.game.pcs[0];
	return { x: pc.Pos.x, y: pc.Pos.y };
});
console.log("move:", JSON.stringify({ from: [move.x0, move.y0], to: [moved.x, moved.y] }));
if (moved.x === move.x0 && moved.y === move.y0) fail("click-to-move stopped working");

await page.screenshot({ path: "probe-combat.png" });
console.log("page errors:", errors.length ? errors.slice(0, 5) : "none");
if (errors.length) fail("page errors present");
await browser.close();
console.log(process.exitCode ? "PROBE FAILED" : "PROBE OK");
