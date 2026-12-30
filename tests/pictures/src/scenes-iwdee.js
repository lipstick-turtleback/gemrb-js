// SPDX-License-Identifier: GPL-2.0-or-later
import {
	click,
	clicks,
	explore,
	key,
	play,
	STAND_STILL,
	scene,
	select,
	settle,
	store,
} from "./scene-steps.js";

const panel = (id, title, ...steps) =>
	scene("iwdee")(`iwdee-${id}`, title, "iwdee-easthaven", [...steps, ...settle()], {
		game: "iwdee",
		firstRun: true,
	});
const options = (id, title, ...buttons) =>
	panel(id, title, key("o"), play(200), ...clicks(...buttons));

const smithy = (id, title, expected, ...steps) =>
	scene("iwdee")(`iwdee-${id}`, title, "iwdee-conlan", [...steps, ...settle()], {
		game: "iwdee",
		expected,
	});
const scout = (id, title, save, ...steps) =>
	scene("iwdee")(`iwdee-${id}`, title, save, [select(0), explore, play(500), ...steps], {
		game: "iwdee",
	});

/** A gameplay moment in Easthaven with the debug party. */
const g = (id, title, ...steps) =>
	scene("iwdee")(`iwdee-${id}`, title, "iwdee-easthaven", [explore, ...steps, ...settle(3000)], {
		game: "iwdee",
	});

export const IWDEE = [
	scout(
		"find-traps",
		"Searching near a trapped offering box",
		"iwdee-offering",
		{ click: { action: 22 } },
		...settle(7100),
		{
			run: (g) => {
				const box = g.area.tileMap.getContainers().find((c) => c.Pos.x === 337 && c.Pos.y === 1519);
				if (!box?.Trapped || !box.TrapDetected)
					throw new Error(
						`unrevealed offering box, search mode ${g.pcs[0].Modal.State}, spell ${g.pcs[0].Modal.Spell}`,
					);
			},
		},
		{ hold: "Tab" },
		play(300),
	),
	// The thief's script will resume searching. Use the HUD toggle to give manual orders.
	scout(
		"stealth",
		"Hiding in the shadows in Easthaven",
		"iwdee-inn",
		click(1, 6),
		{ click: { action: 0 } },
		...settle(1100),
		{
			run: (g) => {
				const pc = g.pcs[0];
				if (pc.Modal.State !== 3 || !(pc.getStat(206) & 16))
					throw new Error(`stealth inactive (mode ${pc.Modal.State}, state ${pc.getStat(206)})`);
			},
		},
	),
	scout(
		"pickpocket",
		"Picking Erevain's pockets at the inn",
		"iwdee-inn",
		{
			run: (g) => {
				g.beforeTheft = g.pcs[0].inventory.Slots.filter(Boolean).length;
			},
		},
		{ click: { action: 1 } },
		{ mouse: { actor: "Erevain" } },
		play(200),
		{ click: { actor: "Erevain" } },
		...settle(3600),
		{
			run: (g) => {
				if (g.pcs[0].inventory.Slots.filter(Boolean).length <= g.beforeTheft)
					throw new Error("no item entered the thief's pack");
			},
		},
	),

	smithy("inventory", "A fighter's equipment in Kuldahar", "GUIINV 2", key("i")),
	smithy(
		"shop",
		"Conlan's smithy, choosing a purchase",
		"GUISTORE 2",
		...store("KUSMITH"),
		click(2, 6),
		click(2, 13),
	),
	smithy(
		"identify",
		"Identification at the smithy",
		"GUISTORE 4",
		...store("KUSMITH"),
		click(3, 2),
		click(4, 13),
	),
	smithy("shop-item", "Inspecting plate armor at Conlan's", "GUISTORE 12", ...store("KUSMITH"), {
		right: { win: 2, id: 5 },
	}),

	options("gameplay", "Gameplay settings", "GAMEPLAY"),
	options("options", "Options in Easthaven"),
	options("feedback", "Feedback settings", "GAMEPLAY", "FEEDBACK"),
	options("autopause", "Auto-pause settings", "GAMEPLAY", "AUTO-PAUSE"),
	options("enhancements", "GemRB enhancements", "GEMRB OPTIONS", "ENHANCEMENTS"),
	options("hidden", "Hidden settings", "GEMRB OPTIONS", "HIDDEN OPTIONS"),
	panel("mage-book", "Mage spells", select(2), key("w")),
	panel("priest-book", "Priest spells", select(1), key("p")),
	panel(
		"portrait",
		"Portrait selection",
		key("r"),
		play(200),
		...clicks("CUSTOMIZE", "APPEARANCE"),
	),
	panel("journal", "Journal in Easthaven", key("j")),

	// --- Gameplay: combat, spells, dialog ---

	// Skeletons risen in Easthaven: melee combat, attack rolls, damage, death.
	g(
		"combat-skeletons",
		"Skeletons attack in Easthaven",
		STAND_STILL,
		{
			run: (g) => {
				const { x, y } = g.pcs[0].Pos;
				const Point = g.pcs[0].Pos.constructor;
				g.center(new Point(x, y + 80));
				for (const [i, name] of ["SKELWAR", "SKELARH1", "ZOMBIE"].entries()) {
					g.act(g.pcs[0], `CreateCreature("${name}",[${x + 120 + i * 60}.${y + 120}],S)`);
				}
			},
		},
		...settle(5000),
	),

	// A mage casts at spawned foes: projectile, impact, effect.
	g(
		"cast-magic-missile",
		"Magic missile in Easthaven",
		STAND_STILL,
		{
			run: (g) => {
				const { x, y } = g.pcs[0].Pos;
				const Point = g.pcs[0].Pos.constructor;
				g.center(new Point(x, y + 80));
				g.act(g.pcs[0], `CreateCreature("SKELWAR",[${x + 200}.${y + 100}],S)`);
			},
		},
		play(500),
		{
			run: (g) => {
				const foe = g.nearestFoe(g.pcs[0]);
				if (!foe) throw new Error("no foe spawned");
				foe.setScriptName("CastTarget");
				g.act(g.pcs[0], 'ForceSpell("CastTarget",WIZARD_MAGIC_MISSILE)');
			},
		},
		...settle(3000),
	),

	// A priest blesses the party.
	g(
		"cast-bless",
		"A blessing in Easthaven",
		{
			run: (g) => {
				g.act(g.pcs[1], "ForceSpell(Myself,CLERIC_BLESS)");
			},
		},
		...settle(3000),
	),

	// The death window: a comrade falls.
	g(
		"death-window",
		"A comrade falls in Easthaven",
		{
			run: (g) => {
				const pc = g.pcs[1];
				pc.setBase(0, 0); // IE_HITPOINTS = 0
				pc.die(null);
			},
		},
		...settle(3000),
	),

	// Area map of Easthaven.
	g("area-map", "The area map of Easthaven", key("m")),
];
