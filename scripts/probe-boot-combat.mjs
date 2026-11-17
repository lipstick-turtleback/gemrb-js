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
// Detach the AR0602 intro script IMMEDIATELY: it PlayDeads the party and strips
// their equipment (authentic demo intro — the player starts captured). The probe
// verifies mechanics, not the intro; the AI phase uses creature scripts only.
await page.evaluate(async () => {
	const eng = window.__grbBoot;
	eng.game.getCurrentArea()?.Scripts.fill(null);
	for (const pc of eng.game.pcs) pc.clearActions();
	// re-equip the fighter in case the intro already ran a DestroyItem pass
	const pc = eng.game.pcs[0];
	await eng.cache.prefetchItem("SW1H01");
	if (!pc.inventory.getSlotItem(35)) {
		pc.inventory.setSlotItemRes("SW1H01", 35);
		pc.inventory.Equipped = 0;
		pc.inventory.cacheAllWeaponInfo();
		pc.refreshEffectsNow();
	}
});
await sleep(4000); // area compose + sprite prefetch

const bootState = await page.evaluate(() => {
	const eng = window.__grbBoot;
	const map = eng.game.getCurrentArea();
	return {
		area: eng.game.currentArea,
		pcs: eng.game.pcs.length,
		actors: map?.actors.length ?? 0,
		fighterWeapon: eng.game.pcs[0]?.weaponInfo?.[0]?.extHeader?.AttackType ?? null,
		fighterAC: eng.game.pcs[0]?.AC?.GetTotal?.() ?? null,
		status: document.getElementById("status").textContent,
	};
});
console.log("boot:", JSON.stringify(bootState));
if (bootState.pcs !== 3) fail(`expected 3 PCs in game.pcs, got ${bootState.pcs}`);
if (!bootState.area) fail("no current area");
if (bootState.fighterWeapon !== 1) fail("fighter has no melee weapon header");
if (bootState.fighterAC !== 8)
	fail(`fighter leather armor should give AC 8, got ${bootState.fighterAC}`);

// Isolate the hit-chain phase: detach the AR0602 intro script (it PlayDeads the
// party — authentic, but chaos for a deterministic click test) and clear any intro
// actions still on the PCs. The authored AI is verified separately below.
await page.evaluate(() => {
	const eng = window.__grbBoot;
	eng.game.getCurrentArea().Scripts.fill(null);
	for (const pc of eng.game.pcs) pc.clearActions();
});

// Place a mephit at a spot clear of other creatures (the start room is crowded —
// actorAt picks the nearest actor, so a stray hostile would steal the click),
// then click it.
const target = await page.evaluate(async () => {
	const eng = window.__grbBoot;
	const map = eng.game.getCurrentArea();
	const pc = eng.game.pcs[0];
	await eng.cache.prefetchCreature("MEPFIR01");
	const foe = eng.gameData.getCreature("MEPFIR01");
	let spot = null;
	for (const [dx, dy] of [
		[120, 90],
		[180, 40],
		[240, 120],
		[300, 60],
		[-160, 120],
	]) {
		const p = { x: pc.Pos.x + dx, y: pc.Pos.y + dy };
		const crowded = map.actors.some(
			(a) => a !== foe && Math.hypot(a.Pos.x - p.x, a.Pos.y - p.y) < 48,
		);
		if (!crowded) {
			spot = p;
			break;
		}
	}
	if (!spot) spot = { x: pc.Pos.x + 400, y: pc.Pos.y + 200 };
	foe.setPos(spot, true);
	map.addActor(foe, true);
	foe.Scripts.fill(null); // isolate the hit chain (AI phase uses a scripted one)
	foe.BaseStats[234] = 255; // IE_EA = EA_ENEMY
	foe.Modified[234] = 255;
	foe.InternalFlags |= 0x10000 | 0x40000; // IF.ACTIVE | IF.VISIBLE
	// center the camera on the target so it is on-screen
	const v = window.__grbView;
	const cv = document.getElementById("view");
	v.x = foe.Pos.x - cv.width / (2 * v.zoom);
	v.y = foe.Pos.y - cv.height / (2 * v.zoom);
	// screen coords for the click (canvas CSS pixels)
	const rect = cv.getBoundingClientRect();
	const sx = ((foe.Pos.x - v.x) * v.zoom * rect.width) / cv.width + rect.left;
	const sy = ((foe.Pos.y - v.y) * v.zoom * rect.height) / cv.height + rect.top;
	return { id: foe.getGlobalID(), hp: foe.getStat(0), sx, sy };
});
console.log("target:", JSON.stringify(target));
await page.mouse.click(target.sx, target.sy);
await sleep(1000);
const commanded = await page.evaluate((id) => {
	const eng = window.__grbBoot;
	return eng.game.pcs.some(
		(p) => p.objects.LastTargetPersistent === id || p.CurrentAction?.actionID === 72,
	);
}, target.id);
if (!commanded) fail("click did not command an attack on the target");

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
	// keep the attack command fresh via the same command path the click uses
	// (the mephit may walk around; a fixed screen click would miss it)
	await page.evaluate((id) => {
		const eng = window.__grbBoot;
		const map = eng.game.getCurrentArea();
		const foe = map.getActorByGlobalID(id);
		if (!foe || foe.getStat(206) & 0x800) return;
		for (const pc of eng.game.pcs) {
			if (pc.getStat(206) & 0x800) continue;
			const action = eng.textCompiler.generateActionDirect("NIDSpecial3()", foe);
			if (action) pc.commandActor(action);
		}
	}, target.id);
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

// Dialog: spawn Imoen, click her (talk input), choose options through the DOM
// panel until the conversation ends.
const imoen = await page.evaluate(async () => {
	const eng = window.__grbBoot;
	const map = eng.game.getCurrentArea();
	const pc = eng.game.pcs[0];
	await eng.cache.prefetchCreature("IMOEN");
	const im = eng.gameData.getCreature("IMOEN");
	im.setPos({ x: pc.Pos.x + 40, y: pc.Pos.y + 10 }, true);
	map.addActor(im, true);
	im.Scripts.fill(null); // keep her still for the click
	const cv = document.getElementById("view");
	const rect = cv.getBoundingClientRect();
	const v = window.__grbView;
	// center the camera on Imoen so she is on-screen for the click
	v.x = im.Pos.x - cv.width / (2 * v.zoom);
	v.y = im.Pos.y - cv.height / (2 * v.zoom);
	const sx = ((im.Pos.x - v.x) * v.zoom * rect.width) / cv.width + rect.left;
	const sy = ((im.Pos.y - v.y) * v.zoom * rect.height) / cv.height + rect.top;
	return { sx, sy, dialog: im.getDialog() };
});
if (imoen.dialog !== "Imoen") fail(`Imoen dialog ref wrong: ${imoen.dialog}`);
await page.mouse.click(imoen.sx, imoen.sy);
let dlgState = null;
for (let i = 0; i < 30; i++) {
	await sleep(300);
	dlgState = await page.evaluate(() => {
		const d = document.getElementById("dialog");
		return {
			visible: d.style.display === "block",
			lines: d.querySelectorAll(".line").length,
			options: d.querySelectorAll("#dialog-options button").length,
			inDialog: window.__grbBoot.gameControl.inDialog(),
		};
	});
	if (dlgState.visible && dlgState.lines >= 1 && dlgState.options >= 1) break;
}
console.log("dialog:", JSON.stringify(dlgState));
if (!dlgState?.visible || dlgState.lines < 1 || dlgState.options < 1) {
	fail("dialog panel did not open with line + options after clicking Imoen");
}
// choose the first option, expect a reply + next state
await page.evaluate(() => document.querySelector("#dialog-options button")?.click());
await sleep(1200);
const dlgAfter = await page.evaluate(() => {
	const d = document.getElementById("dialog");
	return {
		lines: d.querySelectorAll(".line").length,
		replies: d.querySelectorAll(".line.reply").length,
		options: d.querySelectorAll("#dialog-options button").length,
		journal: window.__grbBoot.scriptRuntime.journal.entries.length,
	};
});
console.log("dialog-choice:", JSON.stringify(dlgAfter));
if (dlgAfter.replies < 1 || dlgAfter.lines < 2) fail("dialog choice produced no reply/next state");
if (dlgAfter.journal < 1) fail("dialog journal transition added no entry");
// close via the end window if present, else the -2 choice
await page.evaluate(() => {
	const eng = window.__grbBoot;
	const btn = [...document.querySelectorAll("#dialog-options button")].find((b) =>
		/end dialog/i.test(b.textContent),
	);
	if (btn) btn.click();
	else eng.closeDialogChoice();
});
await sleep(1200);
const dlgEnded = await page.evaluate(() => ({
	visible: document.getElementById("dialog").style.display === "block",
	inDialog: window.__grbBoot.gameControl.inDialog(),
}));
console.log("dialog-end:", JSON.stringify(dlgEnded));
if (dlgEnded.inDialog) fail("dialog did not end");

// Spellcasting: the mage casts Magic Missile at a fresh mephit (damage +
// memorization depletion), the cleric Blesses the fighter (+1 to hit).
const spellSetup = await page.evaluate(async () => {
	const eng = window.__grbBoot;
	const map = eng.game.getCurrentArea();
	const mage = eng.game.pcs.find((p) => p.spellbook?.haveSpell("SPWI112", 0));
	const cleric = eng.game.pcs.find((p) => p.spellbook?.haveSpell("SPPR101", 0));
	const fighter =
		eng.game.pcs.find((p) => p.getBase(7) >= 0 && p !== mage && p !== cleric) ?? eng.game.pcs[0];
	if (!mage || !cleric) return { ok: false, why: "no caster in party" };
	// isolate the cast chain from crowd interference (the headless pins clear the
	// area; here we freeze the crowd — casting in melee is faithfully interruptible)
	for (const a of map.actors) {
		if (eng.game.pcs.includes(a)) continue;
		a.Scripts.fill(null);
		a.clearActions?.();
	}
	await eng.cache.prefetchCreature("MEPFIR01");
	const foe = eng.gameData.getCreature("MEPFIR01");
	foe.setPos({ x: mage.Pos.x + 60, y: mage.Pos.y }, true);
	map.addActor(foe, true);
	foe.Scripts.fill(null);
	const hp0 = foe.getStat(0);
	const thac0Before = fighter.ToHit.total;
	// wound the fighter, then put the cleric in touch range for Cure Light Wounds
	fighter.damage(10, 0, null, 0, 0, 0, 0);
	const fighterHp0 = fighter.getStat(0);
	cleric.setPos({ x: fighter.Pos.x - 34, y: fighter.Pos.y }, true);
	eng.castSpellCommand(mage, "SPWI112", foe);
	eng.castSpellCommand(cleric, "SPPR103", fighter);
	return {
		ok: true,
		hp0,
		thac0Before,
		fighterHp0,
		foeId: foe.getGlobalID(),
		fighterId: fighter.getGlobalID(),
	};
});
if (!spellSetup.ok) fail(`spell setup: ${spellSetup.why}`);
let spellState = null;
let blessIssued = false;
for (let i = 0; i < 50; i++) {
	await sleep(400);
	spellState = await page.evaluate((ids) => {
		const eng = window.__grbBoot;
		const map = eng.game.getCurrentArea();
		const foe = map.getActorByGlobalID(ids.foeId);
		const fighter = map.getActorByGlobalID(ids.fighterId);
		const mage = eng.game.pcs.find((p) => p.spellbook?.knowSpell("SPWI112"));
		const cleric = eng.game.pcs.find((p) => p.spellbook?.knowSpell("SPPR101"));
		return {
			foeHP: foe?.getStat(0),
			fighterHP: fighter?.getStat(0),
			thac0: fighter?.ToHit.total,
			mageUsable: mage?.spellbook.spells[1][0].memorizedSpells.filter((m) => m.Flags).length,
			clericUsable: cleric?.spellbook.spells[0][0].memorizedSpells.filter((m) => m.Flags).length,
			clericIdle: !cleric?.CurrentAction,
			blessed: Boolean(fighter?.Modified[206] & 0x800000),
		};
	}, spellSetup);
	// once Cure has fully resolved (slot spent AND no action in flight — a new
	// commandActor would clobber the cast mid-cast-time), follow up with Bless
	if (!blessIssued && spellState.clericUsable === 1 && spellState.clericIdle) {
		await page.evaluate((ids) => {
			const eng = window.__grbBoot;
			const cleric = eng.game.pcs.find((p) => p.spellbook?.knowSpell("SPPR101"));
			const fighter = eng.game.getCurrentArea().getActorByGlobalID(ids.fighterId);
			eng.castSpellCommand(cleric, "SPPR101", fighter);
		}, spellSetup);
		blessIssued = true;
	}
	if (
		spellState.foeHP < spellSetup.hp0 &&
		spellState.thac0 === spellSetup.thac0Before - 1 &&
		spellState.fighterHP > spellSetup.fighterHp0
	)
		break;
}
console.log(
	"spells:",
	JSON.stringify(spellState),
	"setup:",
	JSON.stringify({ hp0: spellSetup.hp0, thac0Before: spellSetup.thac0Before }),
);

if (!(spellState.foeHP < spellSetup.hp0)) fail("Magic Missile did not damage the mephit");
if (spellState.thac0 !== spellSetup.thac0Before - 1) fail("Bless did not give +1 to hit");
if (!(spellState.fighterHP > spellSetup.fighterHp0))
	fail("Cure Light Wounds did not heal the fighter");
if (spellState.mageUsable !== 1) fail("Magic Missile did not deplete a memorization");
if (spellState.clericUsable !== 0) fail("Cure + Bless did not deplete both priest memorizations");

// Item use: wound the fighter and drink a Potion of Healing via the item bar.
const itemSetup = await page.evaluate(() => {
	const eng = window.__grbBoot;
	const fighter = eng.game.pcs[0];
	fighter.damage(15, 0, null, 0, 0, 0, 0);
	return {
		hp0: fighter.getStat(0),
		buttons: document.querySelectorAll("#itembar button").length,
	};
});
if (itemSetup.buttons < 1) fail("item bar shows no potion for the fighter");
await page.evaluate(() => document.querySelector("#itembar button")?.click());
let itemState = null;
for (let i = 0; i < 20; i++) {
	await sleep(300);
	itemState = await page.evaluate(() => {
		const eng = window.__grbBoot;
		const fighter = eng.game.pcs[0];
		return {
			hp: fighter.getStat(0),
			potions: fighter.inventory.Slots.filter(
				(s) => s?.ItemResRef === "POTN08" && s.Usages?.[0] > 0,
			).length,
		};
	});
	if (itemState.hp > itemSetup.hp0 && itemState.potions === 0) break;
}
console.log("item:", JSON.stringify(itemState), "hp0:", itemSetup.hp0);
if (!(itemState.hp > itemSetup.hp0)) fail("potion did not heal the fighter");
if (itemState.potions !== 0) fail("potion charge was not consumed");

// Scroll: the fighter's Scroll of Acid Resistance (self-use) raises acid resist.
// Re-issue each tick until it lands — the potion just used polluted the item-use
// aura (faithful one-use-per-round), so early attempts may be refused.
const scrollSetup = await page.evaluate(() => {
	const fighter = window.__grbBoot.game.pcs[0];
	return { before: fighter.getStat(17 /* IE_RESISTACID */) };
});
let scrollState = null;
for (let i = 0; i < 30; i++) {
	await sleep(300);
	scrollState = await page.evaluate(() => {
		const eng = window.__grbBoot;
		const fighter = eng.game.pcs[0];
		const scrolls = fighter.inventory.Slots.filter(
			(s) => s?.ItemResRef === "SCRL03" && s.Usages?.[0] > 0,
		).length;
		if (scrolls > 0) eng.useItemCommand(fighter, "SCRL03");
		return { resist: fighter.getStat(17), scrolls };
	});
	if (scrollState.resist >= scrollSetup.before + 50 && scrollState.scrolls === 0) break;
}
console.log("scroll:", JSON.stringify(scrollState), "before:", scrollSetup.before);
if (scrollState.resist < scrollSetup.before + 50) fail("acid resistance scroll did not apply");
if (scrollState.scrolls !== 0) fail("scroll charge was not consumed");

// Fog of war: the party has explored around itself; a far tile stays unexplored.
const fogState = await page.evaluate(() => {
	const map = window.__grbBoot.game.getCurrentArea();
	const pc = window.__grbBoot.game.pcs[0];
	return {
		exploredHere: map.isExplored(pc.Pos),
		visibleHere: map.isVisible(pc.Pos),
		exploredFar: map.isExplored({ x: 1000, y: 1000 }),
	};
});
console.log("fog:", JSON.stringify(fogState));
if (!fogState.exploredHere || !fogState.visibleHere) fail("party position not explored/visible");
if (fogState.exploredFar) fail("far tile should be unexplored");

// Authored creature AI: a fresh scripted mephit must target/attack the party with
// NO click — any party member counts (NearestEnemyOf picks freely).
const ai = await page.evaluate(async () => {
	const eng = window.__grbBoot;
	const map = eng.game.getCurrentArea();
	const pc = eng.game.pcs[0];
	await eng.cache.prefetchCreature("MEPFIR01");
	const foe = eng.gameData.getCreature("MEPFIR01");
	foe.setPos({ x: pc.Pos.x + 50, y: pc.Pos.y + 20 }, true);
	map.addActor(foe, true);
	return {
		id: foe.getGlobalID(),
		partyHP: eng.game.pcs.map((p) => p.getStat(0)),
		partyIds: eng.game.pcs.map((p) => p.getGlobalID()),
		scripted: foe.Scripts.some(Boolean),
	};
});
let aiResult = null;
for (let i = 0; i < 40; i++) {
	await sleep(500);
	aiResult = await page.evaluate((id) => {
		const eng = window.__grbBoot;
		const map = eng.game.getCurrentArea();
		const foe = map.getActorByGlobalID(id);
		return {
			partyHP: eng.game.pcs.map((p) => p.getStat(0)),
			foeTarget: foe?.objects.LastTarget ?? 0,
			foeAction: foe?.CurrentAction?.actionID ?? null,
		};
	}, ai.id);
	const damaged = aiResult.partyHP.some((hp, j) => hp < ai.partyHP[j]);
	if (damaged || ai.partyIds.includes(aiResult.foeTarget)) break;
}
const aiEngaged =
	aiResult.partyHP.some((hp, j) => hp < ai.partyHP[j]) || ai.partyIds.includes(aiResult.foeTarget);
console.log("ai:", JSON.stringify({ ...aiResult, scripted: ai.scripted, engaged: aiEngaged }));
if (!ai.scripted) fail("AI mephit has no BCS scripts attached");
if (!aiEngaged) fail("scripted mephit never engaged the party uncommanded");

await page.screenshot({ path: "probe-combat.png" });
// Loot (last, so it disturbs no earlier phase): kill a mephit, click its ground
// pile, take all through the host loot panel — the kill → loot gameplay loop.
// Verifies the pile's actual dropped item arrives in the party and the pile empties.
const lootSetup = await page.evaluate(async () => {
	const eng = window.__grbBoot;
	const map = eng.game.getCurrentArea();
	const pc = eng.game.pcs[0];
	await eng.cache.prefetchCreature("MEPFIR01");
	const foe = eng.gameData.getCreature("MEPFIR01");
	foe.setPos({ x: pc.Pos.x + 150, y: pc.Pos.y + 60 }, true);
	map.addActor(foe, true);
	foe.Scripts.fill(null);
	foe.BaseStats[234] = 255;
	foe.Modified[234] = 255;
	foe.InternalFlags |= 0x10000 | 0x40000;
	foe.BaseStats[45] = 30; // IE_GOLD — drops as a MISC07 coin stack
	return { id: foe.getGlobalID() };
});
for (let i = 0; i < 60; i++) {
	await sleep(300);
	const st = await page.evaluate((id) => {
		const eng = window.__grbBoot;
		const map = eng.game.getCurrentArea();
		const foe = map.getActorByGlobalID(id);
		if (foe && !(foe.getStat(206) & 0x800)) {
			for (const pc of eng.game.pcs) {
				if (pc.getStat(206) & 0x800) continue;
				const a = eng.textCompiler.generateActionDirect("NIDSpecial3()", foe);
				if (a) pc.commandActor(a);
			}
		}
		const piles = map.tileMap
			.getContainers()
			.filter((c) => c.containerType === 4 && c.inventory.getSlotCount() > 0);
		return { dead: Boolean(foe?.getStat(206) & 0x800), piles: piles.length };
	}, lootSetup.id);
	if (st.dead && st.piles > 0) break;
}
// idle the party (clear attack actions) and center the camera on the pile
const pileClick = await page.evaluate(() => {
	const eng = window.__grbBoot;
	const map = eng.game.getCurrentArea();
	for (const pc of eng.game.pcs) pc.clearActions();
	const pile = map.tileMap
		.getContainers()
		.find((c) => c.containerType === 4 && c.inventory.getSlotCount() > 0);
	if (!pile) return null;
	const v = window.__grbView;
	const cv = document.getElementById("view");
	v.x = pile.Pos.x - cv.width / (2 * v.zoom);
	v.y = pile.Pos.y - cv.height / (2 * v.zoom);
	const rect = cv.getBoundingClientRect();
	return {
		sx: ((pile.Pos.x - v.x) * v.zoom * rect.width) / cv.width + rect.left,
		sy: ((pile.Pos.y - v.y) * v.zoom * rect.height) / cv.height + rect.top,
		items: pile.inventory.Slots.filter(Boolean).map((i) => i.ItemResRef),
	};
});
if (!pileClick) fail("no loot pile formed after the kill");
await sleep(200);
await page.mouse.click(pileClick.sx, pileClick.sy);
await sleep(400);
const lootPanel = await page.evaluate(() => ({
	visible: document.getElementById("loot").style.display === "block",
	rows: document.querySelectorAll("#loot-items .row").length,
}));
console.log("loot:", JSON.stringify({ pile: pileClick.items, panel: lootPanel }));
if (!lootPanel.visible || lootPanel.rows === 0)
	fail("clicking the pile did not open the loot panel");
const takenRef = pileClick.items[0];
await page.evaluate(() => document.getElementById("loot-takeall").click());
await sleep(600);
const looted = await page.evaluate((ref) => {
	const eng = window.__grbBoot;
	const has = eng.game.pcs.some((pc) => pc.inventory.Slots.some((s) => s?.ItemResRef === ref));
	const pile = eng.game
		.getCurrentArea()
		.tileMap.getContainers()
		.find((c) => c.containerType === 4);
	return { has, pileLeft: pile?.inventory.getSlotCount() ?? -1 };
}, takenRef);
console.log("looted:", JSON.stringify({ ...looted, ref: takenRef }));
if (!looted.has) fail("take-all did not move the pile item into the party");
if (looted.pileLeft !== 0) fail("take-all did not empty the pile");
await page.evaluate(() => {
	document.getElementById("loot-close").click();
	for (const pc of window.__grbBoot.game.pcs) pc.clearActions();
});

console.log("page errors:", errors.length ? errors.slice(0, 5) : "none");
if (errors.length) fail("page errors present");
await browser.close();
console.log(process.exitCode ? "PROBE FAILED" : "PROBE OK");
