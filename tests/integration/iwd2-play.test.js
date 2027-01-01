// SPDX-License-Identifier: GPL-2.0-or-later
// Icewind Dale II from its main menu to the first fight, with a ready party.
import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { IE, SClassID } from "@gemrb-js/engine";
import { bootOnSaves } from "@gemrb-js/scenarios/node";
import { gameFolder } from "@gemrb-js/test-kit/game-folder";
import { startPlayer } from "./src/player.js";

const game = gameFolder("Icewind Dale II");
const skip =
	(process.env.GRB_TEST_EE !== "1" || !game) && "needs GRB_TEST_EE=1 and Icewind Dale II";
const quiet = { warning() {}, debug() {}, message() {}, error() {}, once() {}, getLevel: () => 0 };

function folder(t) {
	const root = mkdtempSync(join(tmpdir(), "grb-iwd2-"));
	t.after(() => rmSync(root, { recursive: true, force: true }));
	return root;
}

test("IWD2: archives in CD2, items, films and the texts of scripts are there", {
	skip,
}, async (t) => {
	const eng = await bootOnSaves(folder(t), { game, logger: quiet });
	t.after(() => eng.close?.());
	assert.ok(eng.scheduler.getBytesSync("AR1000", SClassID.IE_ARE_CLASS_ID), "CDPATHS-1");
	assert.ok(eng.scheduler.getBytesSync("WOTC", SClassID.IE_MVE_CLASS_ID), "MVEMOVIE-1");
	const item = eng.guiScriptSvc().getItem("00SWDL02");
	assert.ok(item?.ItemName > 0, "GETITEM-1: the dict of an item, for the scripts");
	assert.ok(eng.game.crtable, "CRTABLE-2: the experience of a kill");
	const { runtime } = eng.scriptEngine ?? { runtime: eng.scriptRuntime };
	assert.equal(typeof runtime.isFading(), "boolean", "RTFADE-1");
	assert.notEqual(runtime.getString(item.ItemName), "", "RTSTRING-1");
});

test("IWD2: from the menu through a party, a level and a fight", { skip }, async (t) => {
	let party = [];
	const player = await startPlayer({
		root: folder(t),
		game,
		menus: async (p) => {
			await p.wait(10);
			const press = async (text) => {
				const there = () => p.buttons().some((one) => one.text === text);
				assert.ok(await p.until(there, 20), `the button "${text}"`);
				await p.pressButton(text);
				await p.wait(5);
			};
			for (const text of ["New Game", "Lady's Lament", "Done"]) await press(text);
			party = p.buttons().map((one) => one.text);
			await press("Done");
		},
	});
	t.after(() => player.close());
	player.deadline = performance.now() + 100_000;
	for (const name of ["Sheris", "Geldin", "Khatja", "Laeris", "Vraedna", "Kylie"])
		assert.ok(party.includes(name), `${name} stands in the party before the game starts`);

	await player.wait(30);
	await player.pressButton("Done"); // the prologue
	assert.ok(await player.until(() => player.talk, 30), "Hedron speaks");
	await player.listen([]);

	const svc = player.eng.guiScriptSvc();
	const select = async (pc) => {
		svc.GameSelectPC(0, false, 1);
		svc.GameSelectPC(pc.InParty, true, 3);
		await player.wait(3);
	};
	const { pcs } = player.game;
	const barButton = (i) => player.buttons().find((one) => one.view.controlId === 6 + i)?.view;

	// the bar: guard, weapon, off hand (IWD2BAR-1, QSLOTLAZY-1)
	const twoWeapons = pcs.find((pc) => pc.getName() === "Khatja");
	await select(twoWeapons);
	assert.ok(barButton(1)?.actions.size > 0, "the weapon in the bar can be pressed");

	// the inventory with a real mouse: it stands still, and everything can go to the ground and back
	await select(pcs[0]);
	await player.key("KeyI", "i");
	await player.wait(10);
	const bag = svc.getView("WIN_INV", 0);
	assert.ok(bag?.isVisible(), "the inventory is open");
	const spot = (id) => {
		const view = bag.getControl(id);
		const { x, y } = view.convertPointToWindow({ x: 0, y: 0 });
		const { w, h } = view.frame;
		return { x: bag.frame.x + x + (w >> 1), y: bag.frame.y + y + (h >> 1) };
	};
	const pile = () => pcs[0].getCurrentArea().getPile(pcs[0].Pos);
	const lying = () => pile()?.inventory.getSlotCount() ?? 0;
	const still = (label) => {
		assert.equal(bag.contentView.frame.y, 0, `${label}: the page stands still`);
		assert.equal(bag.vscroll?.isVisible() ?? false, false, `${label}: no bar over the page`);
	};
	for (const again of ["once", "twice"]) {
		await player.drag(spot(101), spot(81)); // her staff to the ground (DRAGDROP-1)
		await player.wait(4);
		assert.equal(lying(), 1, `dropped ${again}`);
		await player.drag(spot(68), spot(101)); // and back, from the same place (DRAGTWICE-1)
		await player.wait(4);
		assert.equal(lying(), 0, `taken back ${again}`);
	}
	await player.drag(spot(101), spot(81));
	const [first] = Array.from({ length: 1 }, () => pile().inventory.getSlotItem(0));
	for (let i = 0; i < 8; i++)
		pile().inventory.addItem(Object.assign(Object.create(Object.getPrototypeOf(first)), first));
	await player.drag(spot(103), spot(81)); // the page reads the pile again
	await player.wait(4);
	assert.match(
		bag.getControl(0x10000042).text,
		/\d+\/\d+/,
		"PAGEOWN-1: the game's own page shows the weight",
	);
	const row = () => svc.getVar("TopIndex");
	assert.equal(row(), 0, "GROUNDLIST-1: the list stays at its first row");
	await player.wheel(spot(68), 1);
	await player.wait(3);
	assert.equal(row(), 1, "the wheel moves the list");
	still("the wheel over the ground");
	await player.wheel(spot(84), 3);
	await player.drag(spot(84), spot(50));
	await player.wait(3);
	still("the wheel and a drag over the portrait");
	await player.key("KeyI", "i");
	await player.wait(5);

	// a sorcerer's second level brings no spell, and still ends (LUNOSPELL-1)
	const vraedna = pcs.find((pc) => pc.getName() === "Vraedna");
	vraedna.setBase(IE.IE_XP, vraedna.getStat(IE.IE_XP) + 3000);
	await select(vraedna);
	await player.key("KeyR", "r");
	await player.wait(3);
	assert.ok(await player.pressButton("Level Up"));
	await player.wait(5);
	await player.pressButton("Sorcerer");
	await player.wait(2);
	const before = vraedna.getXPLevel(false);
	await player.pressButton("Next"); // the class
	await player.wait(4);
	await player.pressButton("Next"); // the skills, whose points may stay
	await player.wait(4);
	assert.equal(vraedna.getXPLevel(false), before + 1);
	await player.key("KeyR", "r");
	await player.wait(3);

	// goblins on the shore
	const [leader] = pcs;
	const experience = leader.getStat(IE.IE_XP);
	for (let i = 0; i < 14 && leader.getStat(IE.IE_XP) === experience; i++) {
		if (player.talk) {
			await player.listen([]);
			continue;
		}
		const [foe] = player.enemies();
		if (foe) {
			player.selectAll();
			await player.clickActor(foe);
			await player.until(() => !player.alive(foe) || player.talk, 12);
			continue;
		}
		const far = ({ Pos }) => Math.hypot(Pos.x - leader.Pos.x, Pos.y - leader.Pos.y);
		const goblins = player.people().filter((one) => /goblin/i.test(one.getScriptName()));
		goblins.sort((a, b) => far(a) - far(b));
		assert.ok(goblins.length, "there are goblins");
		await player.walk(goblins[0].Pos, { near: 200, clicks: 4 });
	}
	assert.ok(leader.getStat(IE.IE_XP) > experience, "a dead goblin gives experience");
	const log = svc.getView("MsgSys", 0).queryText();
	assert.match(log, /party has gained experience/i, "GAMEFEEDBACK-1: and the log says so");
});
