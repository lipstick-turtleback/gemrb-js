// Headless-Chromium probe for the apps/game host's area handoff. Use the explicit
// debug party so the authored opening cutscene remains independent of the exits.
//   node scripts/probe-boot-travel.mjs [url=http://127.0.0.1:8091/?game=/game]
// SPDX-License-Identifier: GPL-2.0-or-later

import assert from "node:assert/strict";
import { mkdir } from "node:fs/promises";
import puppeteer from "puppeteer-core";

const url = new URL(process.argv[2] ?? "http://127.0.0.1:8091/?game=/game");
url.searchParams.set("debug", "1");
url.searchParams.set("area", "AR0602");
const browser = await puppeteer.launch({
	executablePath: "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
	headless: true,
	args: ["--no-sandbox", "--window-size=1280,900"],
});
const page = await browser.newPage();
const errors = [];
page.on("pageerror", (error) => errors.push(error.message));
await page.setViewport({ width: 1280, height: 900 });

async function takeExit(exitName, destination, entranceName, doorName) {
	await page.evaluate(
		({ exitName, doorName }) => {
			const { game } = window.__grbBoot;
			const map = game.getCurrentArea();
			map.Scripts.fill(null);
			if (doorName) map.tileMap.getDoor(doorName).setDoorOpen(true, false, 0, false);
			const exit = map.tileMap.getInfoPoint(exitName);
			const { x, y, w, h } = exit.BBox;
			const center = { x: Math.floor(x + w / 2), y: Math.floor(y + h / 2) };
			for (const pc of game.pcs) {
				pc.clearActions();
				pc.setPosition(center, true);
			}
			// The debug probe starts at the party-gather point. The usual InfoPoint
			// phase owns UseExit, LeaveArea, and the change to the selected PC's map.
			const leader = game.getPC(0);
			game.selectActor(leader, true);
			leader.setPos(center);
			leader.useExit(exit.getGlobalID());
		},
		{ exitName, doorName },
	);
	await page.waitForFunction(
		(ref) =>
			window.__grbBoot.game.currentArea.toUpperCase() === ref &&
			document.getElementById("areas").value === ref,
		{ timeout: 30000 },
		destination,
	);
	const arrived = await page.evaluate((name) => {
		const { game } = window.__grbBoot;
		const map = game.getCurrentArea();
		const entrance = map.getEntrance(name) && map.resolveEntrance(name, 0);
		const leader = game.getPC(0);
		return {
			allPresent: game.pcs.every((pc) => pc.getCurrentArea() === map),
			distance:
				entrance && Math.hypot(leader.Pos.x - entrance.pos.x, leader.Pos.y - entrance.pos.y),
			landing: leader.Pos,
			expected: entrance?.pos,
		};
	}, entranceName);
	assert.ok(arrived.allPresent, `party transferred to ${destination}`);
	assert.ok(
		arrived.distance != null && arrived.distance < 64,
		`landed near ${entranceName}: ${JSON.stringify(arrived)}`,
	);
	await page.screenshot({ path: `grb-tmp/travel-${destination.toLowerCase()}.png` });
	console.log(`PASS: ${destination} loaded and rendered at ${entranceName}`);
}

async function checkScriptedRetry() {
	await page.waitForFunction(() => window.__grbBoot.game.findMap("AR0601") < 0, { timeout: 10000 });
	const started = await page.evaluate(() => {
		const eng = window.__grbBoot;
		const { game, scriptRuntime: runtime } = eng;
		const source = game.getCurrentArea();
		source.Scripts.fill(null);

		// Simulate an unavailable movement opcode and a synchronous cache miss for
		// this NPC only. The real browser service still prepares the game data.
		const npc = eng.createPartyMember({ name: "TRAVELPROBE" });
		source.addActor(npc, true);
		npc.setPosition(game.getPC(0).Pos, true);
		const createEffect = npc.fxqueue.createEffect.bind(npc.fxqueue);
		const moveOpcode = npc.fxqueue.svc().resolveEffect({ name: "MoveToArea", opcode: -1 });
		npc.fxqueue.createEffect = (opcode, ...params) =>
			opcode === moveOpcode ? null : createEffect(opcode, ...params);

		const prepare = game.services.prepareScriptTravel;
		const loadMap = game.services.loadMapResource;
		const requests = [];
		let ready = false;
		game.services.loadMapResource = (ref, ...params) =>
			ref.toUpperCase() === "AR0601" && !ready ? null : loadMap(ref, ...params);
		game.services.prepareScriptTravel = (ref, actor) => {
			const status = prepare(ref, actor);
			requests.push(status);
			if (status === "ready") ready = true;
			return status;
		};

		const move = eng.textCompiler.generateAction('LeaveArea("AR0601",[2168.1722],0)');
		const follow = eng.textCompiler.generateAction('SetGlobal("TRAVELRETRYPROBE","GLOBAL",1)');
		if (!move || !follow) throw new Error("Could not compile the travel probe actions");
		npc.actionQueue.push(move, follow);
		npc.processActions(runtime);
		window.__travelProbe = { npc, requests };
		return (
			npc.getCurrentArea() === source &&
			npc.getCurrentAction() === move &&
			npc.getNextAction() === follow &&
			requests.includes("pending")
		);
	});
	assert.ok(started, "the cache miss holds the NPC and both actions on the source map");
	await page.waitForFunction(
		() => {
			const { game, scriptRuntime } = window.__grbBoot;
			const { npc, requests } = window.__travelProbe;
			return (
				npc.getCurrentArea()?.getScriptRef().toUpperCase() === "AR0601" &&
				game.currentArea.toUpperCase() === "AR0602" &&
				scriptRuntime.variables.checkVariable(npc, "TRAVELRETRYPROBE", "GLOBAL") === 1 &&
				requests.includes("ready")
			);
		},
		{ timeout: 30000 },
	);
	console.log("PASS: browser preparation resumed the area-local NPC and its next script action");
}

try {
	await page.goto(url.href, { waitUntil: "domcontentloaded" });
	await page.waitForFunction(() => window.__grbBoot && window.__grbView, { timeout: 60000 });
	assert.equal(await page.evaluate(() => window.__grbBoot.game.currentArea), "AR0602");
	await mkdir("grb-tmp", { recursive: true });
	await takeExit("Tran0601", "AR0601", "Exit0602", "Door0601");
	await takeExit("Tran0602", "AR0602", "Exit0601");
	await checkScriptedRetry();
	assert.deepEqual(errors, []);
} finally {
	await browser.close();
}
