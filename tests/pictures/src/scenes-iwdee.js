// SPDX-License-Identifier: GPL-2.0-or-later
// The picture check's scenes of IWD:EE: the small set `iwdee`, as scenes-bg1ee.js is for `bg1`.
//
// One factory applies the game once, the way `one()` does in scenes-bg1ee.js, and the rest of
// the file is read top to bottom in the order the set is drawn: the game's own windows first,
// then places, then what a player does in them. The ids are the file names of the approved
// pictures, so they are never renamed; a scene's `save` is a recipe of packages/scenarios, and
// `expected` names the window that must be on the screen when the picture is taken.

import {
	act,
	cast,
	click,
	clicks,
	DUAL_CLASS,
	explore,
	key,
	look,
	play,
	STAND_STILL,
	scene,
	select,
	settle,
	store,
} from "./scene-steps.js";

/** From the main menu to the single-player submenu: both opening films are escaped (see `menu` below). */
const CHOOSER = [key("Escape"), play(2000)];
/** START window 11: control 1 is Icewind Dale and 2 Heart of Winter. */
const MENU = [...CHOOSER, click(11, 1), play(2000), key("Escape"), play(500)];
/** The submenu's own door: `Start2.py:78–110` promotes the same five controls to it. */
const SINGLE = [...MENU, click("single player"), play(500)];
/** The party the game comes with (GUIPARTY window 0). */
const PARTY = [...SINGLE, click("new game"), play(2500)];
/** A new character in the place of the first one: the name asks whether to remove him, the free place leads to CharGen. */
const NEWCOMER = [
	...PARTY,
	click("Gorris"),
	click("delete"),
	click("Create Character"),
	play(2500),
];
/** The same for Heart of Winter. */
const WINTER = [
	...CHOOSER,
	click(11, 2),
	play(2000),
	key("Escape"),
	play(500),
	click("single player"),
	play(500),
	click("new game"),
	play(2500),
];
/** A girl, chosen on the gender page and accepted (GUICG1: female is control 3, done control 0). */
const GIRL = [...NEWCOMER, click("GENDER"), click(1, 3), click(1, 0), play(400)];
/**
 * The appearance page is where the gender page's DONE leads (GUICG1 NextPress → GUIPortraitCommon,
 * GUICG1.py:68–76), and its own DONE returns to the overview with step 2 open.
 */
const SHOWN = [...GIRL, click(11, 0), play(400)];
/** A half-elf, taken on the race page and done with (GUICG8: the races are controls 2…, done 0). */
const HUMAN2 = [...SHOWN, click("RACE"), click("HALF-ELF"), click(8, 0), play(400)];
/** A fighter, taken on the class page and done with. */
const FIGHTER = [...HUMAN2, click("CLASS"), click("FIGHTER"), click(22, 7), play(400)];
/** Of the lawful good sort, taken on the alignment page and done with. */
const LAWFUL = [...FIGHTER, click("ALIGNMENT"), click("LAWFUL GOOD"), click(3, 0), play(400)];

/** From the race to the page where a class spends its points. */
const skillsOf = (name) => [
	...HUMAN2,
	...clicks("CLASS", name),
	click(22, 7),
	play(400),
	...clicks("ALIGNMENT", "TRUE NEUTRAL"),
	click(3, 0),
	play(400),
	...clicks("ABILITIES", "DONE"),
	play(400),
	click("SKILLS"),
	play(400),
	...settle(),
];

/** A scene of this game, and nothing else of it: the id keeps the `iwdee-` prefix the pictures are named with. */
const one = (id, title, save, steps, more) =>
	scene("iwdee")(`iwdee-${id}`, title, save, steps, { ...more, game: "iwdee" });

/**
 * A window of the game's own, opened from the debug party's place in Easthaven. `firstRun` wipes
 * the settings kept in the page, so the picture does not depend on what an earlier scene chose.
 */
const panel = (id, title, ...steps) =>
	one(id, title, "iwdee-easthaven", [...steps, ...settle()], { firstRun: true });

/** The game's options, page by page: the key, then the buttons of the pages asked for. */
const options = (...pages) => [key("o"), play(200), ...clicks(...pages)];

/** The smithy in Kuldahar: the store is the game's own, and `expected` is the window it opens. */
const smithy = (id, title, expected, ...steps) =>
	one(id, title, "iwdee-conlan", [...steps, ...settle()], { expected });

/** A thief at work: the first member selected, the area explored, then what is asked of them. */
const scout = (id, title, save, ...steps) =>
	one(id, title, save, [select(0), explore, play(500), ...steps]);

/** A gameplay moment in Easthaven with the debug party, with time to let it play out. */
const g = (id, title, ...steps) =>
	one(id, title, "iwdee-easthaven", [explore, ...steps, ...settle(3000)]);

/**
 * A place whose chapter opens with a film, or with text, when the party comes in: skip it.
 *
 * The same three steps scenes-bg2ee.js uses for the Underdark and Watcher's Keep. Without them the
 * picture is the chapter screen — a wooden plaque with no words on it, the game's own message window
 * hidden behind it — which is right to the byte and useless to look at.
 */
const arrive = [play(4000), key("Escape"), play(2000)];

/** A place seen as a player first sees it: explored, the pointer out of the way, then what stays. */
const place = (id, title, save, ...steps) =>
	one(id, title, save, [explore, ...steps, ...settle(3000)]);

// ---------------------------------------------------------------------------------------------
// The game's own windows, in the states a player meets them
// ---------------------------------------------------------------------------------------------

const WINDOWS = [
	// The menu before any game, drawn as `menu-*` draws BG2:EE's.
	one("chooser", "Icewind Dale or Heart of Winter", null, [...CHOOSER, ...settle()]),
	one("menu-winter", "The main menu of Heart of Winter", null, [
		...WINTER.slice(0, -4),
		...settle(),
	]),
	one("party", "The party the game comes with", null, [...PARTY, ...settle()]),
	one("party-winter", "The party of Heart of Winter", null, [...WINTER, ...settle()]),
	one("party-character", "A character of the party", null, [...PARTY, click(0, 8), ...settle()]),
	one("party-remove", "The question before a character leaves", null, [
		...PARTY,
		click("Gorris"),
		...settle(),
	]),
	one("party-vacant", "A free place in the party", null, [
		...PARTY,
		click("Gorris"),
		click("delete"),
		...settle(),
	]),
	one("begin", "The party of six begins in Easthaven", null, [
		...PARTY,
		click("done"),
		play(12000),
		click("done"),
		play(9000),
		...settle(),
	]),
	one("begin-winter", "The party of Heart of Winter begins in Lonelywood", null, [
		...WINTER,
		click("done"),
		play(12000),
		key("Escape"),
		play(12000),
		...settle(),
	]),
	one("menu", "The main menu of Icewind Dale", null, [...MENU, ...settle()]),
	one("menu-single", "New game, load game, tutorial", null, [...SINGLE, ...settle()]),
	one("menu-quit", "The question before leaving", null, [...MENU, key("Escape"), ...settle()]),
	// A new character of IWD:EE, page by page as scenes-bg2ee.js draws BG2:EE's `create-*`.
	one("create-start", "A new character: nothing chosen yet", null, [...NEWCOMER, ...settle()]),
	one("create-gender", "The choice of gender", null, [
		...NEWCOMER,
		click("GENDER"),
		play(400),
		...settle(),
	]),
	one("create-appearance", "The portrait and its colours", null, [...GIRL, ...settle()]),
	one("create-race", "The choice of race", null, [...SHOWN, click("RACE"), play(400), ...settle()]),
	one("create-class", "The choice of class", null, [
		...HUMAN2,
		click("CLASS"),
		play(400),
		...settle(),
	]),
	one("create-alignment", "The choice of alignment", null, [
		...FIGHTER,
		click("ALIGNMENT"),
		play(400),
		...settle(),
	]),
	one("create-abilities", "The roll of the dice", null, [
		...LAWFUL,
		click("ABILITIES"),
		play(400),
		...settle(),
	]),
	one("create-proficiencies", "The weapons of a fighter", null, skillsOf("FIGHTER")),
	one("create-skills", "The skills of a thief", null, skillsOf("THIEF")),

	smithy("item", "What an item is", "GUIINV 5", key("i"), play(300), { right: { win: 2, id: 11 } }),
	// a story with a name over it, lists with details, rows of numbers, and more of them than the page holds (DESCTEXT-1)
	smithy(
		"item-magic",
		"What a magic sword is",
		"GUIINV 5",
		{
			run: (g) => {
				const { inventory } = g.pcs[0];
				const slot = inventory.constructor.getArmorSlot();
				inventory.Slots[slot] = null;
				inventory.addSlotItemRes("TURODAH", slot, 1, 0, 0);
				inventory.Slots[slot].Flags |= 1; // identified
			},
		},
		key("i"),
		play(300),
		{ right: { win: 2, id: 11 } },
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

	// A temple and an inn are two more of the game's own stores, and each opens a page of its own:
	// cures, drinks and healing at the temple of Kuldahar, rooms to rent at the inn.
	one("temple", "Healing at the temple of Kuldahar", "iwdee-conlan", [
		...store("KUTEMPLE"),
		...settle(),
	]),
	one("inn", "Rooms at the Kuldahar inn", "iwdee-conlan", [...store("KUINN1"), ...settle()]),

	// A member with the experience for the next level: the record's own LEVEL UP button, the page it
	// opens and the weapon slots of a second class, the way scenes-bg2ee.js does it.
	one("level-up", "A level gained: points to spend", "iwdee-level-up", [
		key("r"),
		play(200),
		click("LEVEL UP"),
		...settle(),
	]),
	one("level-up-skills", "A thief's level: skills and weapons", "iwdee-level-up", [
		select(3),
		key("r"),
		play(200),
		click("LEVEL UP"),
		...settle(),
	]),
	one("dual-class-proficiencies", "The weapons of the second class", "iwdee-level-up", [
		...DUAL_CLASS,
		...clicks("CLASS", "FIGHTER", "DONE"),
		play(200),
		click(5, 4),
		...settle(),
	]),

	// The record sheet and everything behind it, page for page as scenes-bg2ee.js draws
	// BG2:EE's: the labels are the game's own, so a missing one fails the scene loudly.
	panel("record", "Character record", key("r")),
	panel(
		"record-information",
		"What a character has done",
		key("r"),
		play(200),
		click("INFORMATION"),
	),
	panel("customize", "Customize", key("r"), play(200), click("CUSTOMIZE")),
	panel("customize-colors", "Other colors", key("r"), play(200), ...clicks("CUSTOMIZE", "COLORS")),
	panel("customize-sounds", "Another voice", key("r"), play(200), ...clicks("CUSTOMIZE", "SOUNDS")),
	panel(
		"customize-script",
		"Another script",
		key("r"),
		play(200),
		...clicks("CUSTOMIZE", "SCRIPT"),
	),
	panel(
		"customize-biography",
		"Biography",
		key("r"),
		play(200),
		...clicks("CUSTOMIZE", "BIOGRAPHY"),
	),
	panel("export", "Export a character", key("r"), play(200), click("EXPORT")),
	// A fighter's book has nothing to show; the empty page is the point (GUIMGC:no-spells).
	panel("no-spells", "The book of a fighter", select(0), key("w")),

	// The two halves of the save system a player meets from the options window, as
	// scenes-bg2ee.js draws them for BG2:EE.
	panel("save-game", "Save game", ...options("SAVE GAME")),
	panel("load-game", "Load game", ...options("LOAD GAME")),

	panel("gameplay", "Gameplay settings", ...options("GAMEPLAY")),
	panel("help", "What the buttons do", { click: [39, 592] }, play(300)),
	panel("options", "Options in Easthaven", ...options()),
	panel("feedback", "Feedback settings", ...options("GAMEPLAY", "FEEDBACK")),
	panel("autopause", "Auto-pause settings", ...options("GAMEPLAY", "AUTO-PAUSE")),
	panel("enhancements", "GemRB enhancements", ...options("GEMRB OPTIONS", "ENHANCEMENTS")),
	panel("hidden", "Hidden settings", ...options("GEMRB OPTIONS", "HIDDEN OPTIONS")),
	panel("quit", "Leave the game?", ...options("QUIT GAME")),

	// IWD:EE keeps the book, the portrait and the journal of its own art (IWDPORT-1, IWDINV-1).
	panel("mage-book", "Mage spells", select(2), key("w")),
	panel("spell", "What a spell does", select(2), key("w"), play(300), {
		right: { win: 2, id: 27 },
	}),
	panel("priest-book", "Priest spells", select(1), key("p")),
	panel(
		"portrait",
		"Portrait selection",
		key("r"),
		play(200),
		...clicks("CUSTOMIZE", "APPEARANCE"),
	),
	panel("journal", "Journal in Easthaven", key("j")),
	one("world-map", "The world map of the North", "iwdee-kuldahar", [
		...arrive,
		key("m"),
		play(300),
		click(2, 1),
		...settle(),
	]),
	one("area-map", "The area map of Easthaven", "iwdee-easthaven", [
		explore,
		key("m"),
		...settle(3000),
	]),
];

// ---------------------------------------------------------------------------------------------
// Places: the Vale, Easthaven, Kuldahar, and the depths the campaign leads through
// ---------------------------------------------------------------------------------------------

const PLACES = [
	place("easthaven", "Easthaven by day, under the first snow", "iwdee-easthaven"),
	place("kuldahar", "Kuldahar under the great tree", "iwdee-kuldahar", ...arrive),
	// The chapter's own screen, the way the game meets a player who comes into Kuldahar:
	// `chptxt1.2da`'s caption and narration over the area (CHAPTERBODY-1).
	place("chapter-one", "Chapter One, over Kuldahar", "iwdee-kuldahar", play(45_000)), // its text rolls in
	// The chapter hubs the campaign walks through, in the order it walks them. Three of the five
	// open with an area-scripted encounter — the hermit after the avalanche, a verbeeg on the temple
	// road, the Neo-Orogs at Dorn's Deep — so their pictures are those moments, named as such; the
	// Vale and Wyrm's Tooth show the place itself. Every one of them is drawn by `place()`, as the
	// BG2:EE and BG1:EE places are.
	place("pass", "Kuldahar Pass: the hermit finds the party after the avalanche", "iwdee-pass"),
	place("vale", "The Vale of Shadows, its snow and its barrows", "iwdee-vale"),
	place(
		"forgotten-temple",
		"A verbeeg blocks the way to the Temple of the Forgotten God",
		"iwdee-temple",
	),
	place("dragonseye", "The depths of Dragon's Eye", "iwdee-dragonseye"),
	place("severed-hand", "The Severed Hand, crowded and dark", "iwdee-severed-hand"),
	place("dorns-deep", "Dorn's Deep: Neo-Orogs halt the party at the pass", "iwdee-dorns-deep"),
	place("wyrm", "Wyrm's Tooth, the glacier above Dorn's Deep", "iwdee-wyrm"),
	// The far ends of the campaign, Heart of Winter and Trials of the Luremaster.
	place(
		"frozen-easthaven",
		"Easthaven under the ice of the last chapter",
		"iwdee-frozen-easthaven",
	),
	place("crystal-tower", "The crystal tower over Easthaven", "iwdee-crystal-tower"),
	place("hand-garden", "A tower of the Severed Hand", "iwdee-hand-garden"),
	place("ice-palace", "The ice halls of Wyrm's Tooth", "iwdee-ice-palace"),
	place("lava", "Lower Dorn's Deep and its rivers of fire", "iwdee-lava"),
	// The expansion opens with the film of the seer: skip it.
	place(
		"lonelywood",
		"Lonelywood, where Heart of Winter begins",
		"iwdee-lonelywood",
		...arrive,
		explore,
	),
	place("barbarians", "The camp of the barbarians", "iwdee-barbarians"),
	place("burial-isle", "The Burial Isle", "iwdee-burial-isle"),
	place("glacier", "The caves inside the glacier", "iwdee-glacier"),
	place("castle", "The castle of Trials of the Luremaster", "iwdee-castle"),
	place("jungle-caves", "The green caves under the castle", "iwdee-jungle-caves"),
	// Every creature that only IWD:EE has, each in its own body (IWDCREATURE-1).
	place(
		"people",
		"The people, spirits and suits of armour of the north",
		"iwdee-people",
		STAND_STILL,
	),
	place("monsters", "The great monsters of the north", "iwdee-monsters", STAND_STILL),
	// The same tiles at another hour: IWD:EE has no night art, so only the light changes.
	place("easthaven-night", "Easthaven after dark", "iwdee-easthaven-night"),
];

// ---------------------------------------------------------------------------------------------
// What a thief, a fighter and a mage do: searching, hiding, stealing, fighting, casting, dying
// ---------------------------------------------------------------------------------------------

const GAMEPLAY = [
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

	// Resting: the clock runs eight hours, the party heals and the day changes.
	g(
		"rest",
		"Making camp in Easthaven",
		{
			run: (g) => {
				g.beforeRest = { hp: g.pcs[0].getBase(0) }; // IE_HITPOINTS = 0
				g.pcs[0].setBase(0, Math.max(1, g.beforeRest.hp - 6));
				g.act(g.pcs[0], "RestParty()");
			},
		},
		// Eight game hours, and the clock only moves as the harness plays it.
		...settle(12000),
		{
			run: (g) => {
				if (g.pcs[0].getBase(0) <= g.beforeRest.hp - 6)
					throw new Error(`rest healed nothing (${g.pcs[0].getBase(0)} hp)`);
			},
		},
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

	// The end of the game: everyone dead opens GUIWORLD's DeathWindow, which asks LOAD or QUIT
	// (GUIWORLD.py:107-142). IWD:EE ships no party-death film, so the port logs the miss instead of
	// playing one (known-issues.md) and the window follows at once; the Escape is the player's
	// gesture that must not close it (DEATH-ESC-1), and the window that stays is the picture.
	g(
		"game-over",
		"Everyone falls in Easthaven",
		{
			run: (g) => {
				for (const pc of g.pcs) {
					pc.setBase(0, 0); // IE_HITPOINTS = 0
					pc.die(null);
				}
			},
		},
		play(1500),
		key("Escape"),
		play(1500),
		...settle(4000),
	),
];

// ---------------------------------------------------------------------------------------------
// Talk: three of the game's own conversations, each in the room it happens in
// ---------------------------------------------------------------------------------------------

const DIALOG = [
	// Conlan the smith in Kuldahar: center on Conlan, then start dialog.
	one("dialog-conlan", "Conlan speaks at the smithy", "iwdee-conlan", [
		select(0),
		explore,
		play(500),
		{
			run: (g) => {
				const conlan = g.area.actors.find((a) => !a.InParty && a.getName().startsWith("Conlan"));
				if (!conlan) throw new Error("Conlan not found in AR2103");
				const pc = g.pcs[0];
				g.center({
					x: (pc.Pos.x + conlan.Pos.x) / 2,
					y: (pc.Pos.y + conlan.Pos.y) / 2,
				});
			},
		},
		act(0, 'StartDialogOverride("DCONLAN",Myself,0,0,0)'),
		...settle(4000),
	]),

	// Erevain at the Easthaven inn: party near Erevain, camera centered on him for the dialog.
	one("dialog-erevain", "Erevain speaks at the inn", "iwdee-inn", [
		select(0),
		explore,
		play(500),
		{
			run: (g) => {
				const erevain = g.area.actors.find((a) => !a.InParty && a.getName().startsWith("Erevain"));
				if (!erevain) throw new Error("Erevain not found in AR1008");
				const pc = g.pcs[0];
				g.center({
					x: (pc.Pos.x + erevain.Pos.x) / 2,
					y: (pc.Pos.y + erevain.Pos.y) / 2,
				});
			},
		},
		act(0, 'StartDialogOverride("DEREVAIN",Myself,0,0,0)'),
		...settle(4000),
	]),

	// The inn's bar area: party at the game's entrance (FR1000), near the Innkeeper.
	one("inn-bar", "The bar at the Easthaven inn", "iwdee-inn-entry", [
		select(0),
		explore,
		play(500),
		{
			run: (g) => {
				// The Innkeeper is the non-party actor closest to the party at the entrance.
				const pc = g.pcs[0];
				const npcs = g.area.actors.filter((a) => !a.InParty);
				if (npcs.length === 0) throw new Error("no NPCs in AR1008");
				npcs.sort(
					(a, b) =>
						Math.hypot(a.Pos.x - pc.Pos.x, a.Pos.y - pc.Pos.y) -
						Math.hypot(b.Pos.x - pc.Pos.x, b.Pos.y - pc.Pos.y),
				);
				const nearest = npcs[0];
				g.center({
					x: (pc.Pos.x + nearest.Pos.x) / 2,
					y: (pc.Pos.y + nearest.Pos.y) / 2,
				});
			},
		},
		...settle(3000),
	]),

	// Arundel in Easthaven: spawn the NPC and start a dialog.
	g(
		"dialog-arundel",
		"Arundel speaks in Easthaven",
		STAND_STILL,
		{
			run: (g) => {
				const { x, y } = g.pcs[0].Pos;
				const Point = g.pcs[0].Pos.constructor;
				g.center(new Point(x, y + 60));
				g.act(g.pcs[0], `CreateCreature("ARUNDEL",[${x + 80}.${y + 80}],S)`);
			},
		},
		play(500),
		act(0, 'StartDialogOverride("DARUNDEL",Myself,0,0,0)'),
		...settle(4000),
	),
];

// ---------------------------------------------------------------------------------------------
// Spells as strips of twelve moments, the way `spells` does it for BG2:EE: `cast()` builds the
// gameplay scene, and this game's set and mount are put back over it, as `bg1-cast-lightning` does.
// ---------------------------------------------------------------------------------------------

const SPELLS = [
	{
		...cast(
			"iwdee-cast-missiles",
			"IWD:EE: three magic missiles cross Easthaven",
			"iwdee-foes",
			2,
			"ForceSpell([EVILCUTOFF],WIZARD_MAGIC_MISSILE)",
			STAND_STILL,
		),
		set: "iwdee",
		game: "iwdee",
	},
	{
		// The caster's own side, as `cast-stoneskin` in BG2:EE: the arcane buff of IWD:EE's own art,
		// which needs no foe to be seen (a foe-targeted cast logged an unmatched EA on this save).
		...cast(
			"iwdee-cast-stoneskin",
			"IWD:EE: stone skin on the mage",
			"iwdee-foes",
			2,
			"ForceSpell(Myself,WIZARD_STONE_SKIN)",
		),
		set: "iwdee",
		game: "iwdee",
	},
];

/** The spells IWD:EE adds to those of BG2:EE, or draws in another way, as strips of their own. */
const strip = (id, title, member, text) => ({
	...cast(`iwdee-cast-${id}`, `IWD:EE: ${title}`, "iwdee-high-magic", member, text, STAND_STILL),
	set: "iwdee",
	game: "iwdee",
});
const MAGE = 3;
const PRIEST = 2;
const OWN_SPELLS = [
	strip("seven-eyes", "seven eyes circle the mage", MAGE, "ForceSpell(Myself,WIZARD_SEVEN_EYES)"),
	strip("fireball", "a fireball among trolls", MAGE, "ForceSpell([EVILCUTOFF],WIZARD_FIREBALL)"),
	strip("ice-storm", "an ice storm", MAGE, "ForceSpell([EVILCUTOFF],WIZARD_ICE_STORM)"),
	strip("great-shout", "a great shout", MAGE, "ForceSpell([EVILCUTOFF],WIZARD_GREAT_SHOUT)"),
	strip("shades", "shades rise", MAGE, "ForceSpell([EVILCUTOFF],WIZARD_SHADES)"),
	strip("lightning", "a lightning bolt", MAGE, "ForceSpell([EVILCUTOFF],WIZARD_LIGHTNING_BOLT)"),
	strip(
		"scorcher",
		"Agannazar's scorcher",
		MAGE,
		"ForceSpell([EVILCUTOFF],WIZARD_AGANNAZAR_SCORCHER)",
	),
	strip(
		"alicorn-lance",
		"an alicorn lance",
		PRIEST,
		"ForceSpell([EVILCUTOFF],CLERIC_ALICORN_LANCE)",
	),
	strip(
		"moonlight",
		"a wall of moonlight",
		PRIEST,
		"ForceSpell([EVILCUTOFF],CLERIC_WALL_OF_MOONLIGHT)",
	),
	strip(
		"smashing-wave",
		"a smashing wave",
		PRIEST,
		"ForceSpell([EVILCUTOFF],CLERIC_SMASHING_WAVE)",
	),
];

export const IWDEE = [...WINDOWS, ...PLACES, ...GAMEPLAY, ...DIALOG, ...SPELLS, ...OWN_SPELLS];
