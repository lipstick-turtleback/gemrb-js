// SPDX-License-Identifier: GPL-2.0-or-later
// Icewind Dale II from its main menu to the first fight, with a ready party.
import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { IE, SClassID } from "@gemrb-js/engine";
import { Actor } from "@gemrb-js/engine/core/Scriptable/Actor.js";
import { setBAM } from "@gemrb-js/engine/plugins/GUIScript/GUIScript.js";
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
	const plain = (name) => eng.gameData.getAnySprite(name, 0, 0)?.plain ?? false;
	assert.deepEqual(
		["FORM0", "stonshil", "STONSPEL", "GUIPFC", item.ItemIcon, "SPWI101B"].map(plain),
		[true, true, true, true, false, false],
		"ICONRULE-1: what is made in the stone of the panel, and no item or spell",
	);
	const patch = { setPicture: (picture) => Object.assign(patch, { picture }) };
	setBAM(eng.guiScriptSvc().gs ?? eng.guiScriptSvc(), patch, "COLGRAD", 0, 0, 5);
	assert.equal(patch.picture.plain, true, "ICONRULE-1: a colored copy too");
	// SAVEBAR-1: this game was opened without the title page, whose script says how to read the action bar
	const hero = { PCStats: { QSlots: [7, 16, 17, 5, 3, 73, 94, 110, 80, 81, 82, 10] } };
	const bar = hero.PCStats.QSlots.map((_, i) => Actor.prototype.iWD2GemrbQslot.call(hero, i));
	const own = [25, 2, 53, 74, 80, 60, 61, 62, 13];
	assert.deepEqual(bar.slice(3), own, "skills, spells, a song, items, innate");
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
	for (const pc of player.eng.game.pcs) {
		const voice = pc.getSoundFolder(1, `${pc.PCStats.SoundSet}01`);
		assert.ok(svc.hasResource(voice, SClassID.IE_WAV_CLASS_ID), `${pc.getName()} speaks: ${voice}`); // VOICECHR-1
	}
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

	// the page of the keys (KEYPAGE-1): "I" goes from the inventory to the map, and back with Default
	const view = (id) => [...svc.windowManager.windows].map((w) => w.getControl(id)).find(Boolean);
	const keyOf = (row) => player.eng.keyMap.lookupFunction(row)?.key;
	const openKeys = async () => {
		assert.ok(await player.pressButton("Keyboard"));
		await player.wait(3);
	};
	await player.key("KeyO", "o");
	await player.wait(5);
	await openKeys();
	await player.pressView(view(104)); // the row of the map
	await player.key("KeyI", "i");
	await player.wait(3);
	assert.ok(await player.pressButton("Yes"), "it asks before the inventory loses its key");
	await player.wait(3);
	await player.pressButton("Done");
	assert.equal(String.fromCharCode(keyOf("Map")), "i");
	assert.equal(keyOf("Inventory"), 0);
	await openKeys();
	await player.pressButton("Default");
	await player.pressButton("Done");
	assert.equal(String.fromCharCode(keyOf("Map"), keyOf("Inventory")), "mi");
	await player.key("KeyO", "o");
	await player.wait(3);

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

test("IWD2: a cleric made by hand, from her race to her prayers, begins the game", {
	skip,
}, async (t) => {
	const seen = {};
	const player = await startPlayer({
		root: folder(t),
		game,
		menus: async (p) => {
			p.deadline = performance.now() + 100_000;
			await p.wait(10);
			const press = async (...texts) => {
				for (const text of texts) {
					const there = () => p.buttons().some((one) => one.text === text);
					assert.ok(
						await p.until(there, 20),
						`the button "${text}" among ${p.buttons().map((one) => one.text)}`,
					);
					await p.pressButton(text);
					await p.wait(3);
				}
			};
			const page = (id, known) =>
				p.windows().find((one) => one.windowId === id && one.isVisible() && one.getControl(known));
			const left = (id, label) => Number(page(id, label)?.getControl(label)?.text ?? 0);
			/** Presses the plus buttons of a page until nothing is left to spend. */
			const spend = async (id, label, pluses) => {
				for (let round = 0; round < 40 && left(id, label) > 0; round++)
					for (const plus of pluses)
						if (left(id, label) > 0) await p.pressView(page(id, label).getControl(plus));
				assert.equal(left(id, label), 0, `page ${id} is spent`);
			};
			const spells = async (title, picks) => {
				const [window] = [page(7, 0x10000000)];
				assert.equal(window.getControl(0x10000000).text, title);
				assert.equal(left(7, 0x1000001b), picks);
				for (let i = 0; i < picks; i++) await p.pressView(window.getControl(2 + i));
				await press("Done");
			};
			await press("New Game", "New Party", "Done", "Create Character");
			await press("Gender", "Female", "Next", "Next", "Race", "Elf", "Next");
			await press("Class", "Cleric", "Next", "Watcher of Helm", "Next");
			await press("Alignment", "Lawful Good", "Next", "Abilities");
			await spend(4, 0x10000002, [24, 16]); // Wisdom first, then Strength
			await press("Next");
			const shown = p.buttons().map((one) => one.text);
			assert.ok(
				shown.some((text) => /Alignment: Lawful Good/.test(text)),
				"FIRSTALIGN-1",
			);
			await press("Skills");
			await spend(6, 0x1000000c, [14, 16, 18]);
			await press("Next");
			await spend(55, 0x1000000c, [14, 16, 18, 20, 22, 24, 26, 28, 30, 32]);
			await press("Next");
			await spells("Memorize Divine Spells", 2);
			await spells("Memorize Domain Spells", 1);
			await press("Appearance", "Done", "Next", "Name");
			for (const letter of "mira") await p.key(`Key${letter.toUpperCase()}`, letter);
			await press("Done", "Biography", "Cancel", "Finish");
			seen.names = p.buttons().map((one) => one.text);
			await press("Done");
		},
	});
	t.after(() => player.close());
	assert.ok(seen.names.includes("mira"), "she stands in the party");
	player.deadline = performance.now() + 60_000;
	const prologue = () => player.buttons().some((one) => one.text === "Prologue");
	assert.ok(await player.until(prologue, 300), "the text of the prologue");
	const hero = player.game.getPC(0, false);
	assert.equal(hero.getName(), "mira");
	assert.equal(hero.getStat(IE.IE_RACE), 2, "an elf");
	assert.equal(hero.getStat(IE.IE_SUBRACE), 0, "LASTPICK-1: a moon elf, not the last of the list");
	const ready = (type) => hero.spellbook.spells[type][0].memorizedSpells.length;
	assert.deepEqual([ready(1), ready(7)], [2, 1], "PRIESTPREP-1");
	const charisma = Math.floor(hero.getStat(IE.IE_CHR) / 2) - 5;
	const turns = hero.spellbook.spells[8][0].memorizedSpells;
	const uses = turns.filter((one) => one.SpellResRef.toUpperCase() === "SPIN970").length;
	assert.equal(uses, Math.max(1, 3 + charisma), "TURNCOUNT-1");
});
