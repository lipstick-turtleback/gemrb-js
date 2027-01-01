// SPDX-License-Identifier: GPL-2.0-or-later
// The picture check's scenes of BG2:EE, in three sets: `windows` has the game's own windows in the states a player
// meets, `gameplay` has places, talk and fights, and `spells` has fights with two spells each, as strips of twelve moments.

import {
	act,
	cast,
	click,
	clicks,
	explore,
	key,
	look,
	MOMENTS,
	play,
	STAND_STILL,
	scene,
	select,
	settle,
	store,
} from "./scene-steps.js";

const w = scene("windows");
const g = scene("gameplay");

/** From the main menu to a new Shadows of Amn character. */
const NEW_GAME = [
	key("Escape"),
	click(11, 1),
	play(1500),
	key("Escape"),
	play(1500),
	click("SINGLE PLAYER"),
	click("NEW GAME"),
	play(800),
];
const GENDER = [click("GENDER"), click(1, 3), click(1, 0), play(200)];
const PORTRAIT = [click(11, 0), play(200)];
const RACE = [...clicks("RACE", "HALF-ELF", "DONE"), play(200)];
const CLASS = [...clicks("CLASS", "MAGE"), play(200)];
/** From the first window of character creation to the page of a class's skills or weapons. */
const newcomer = (name) => [
	...GENDER,
	...PORTRAIT,
	...RACE,
	...clicks("CLASS", name, name, "DONE"),
	play(200),
	...clicks("ALIGNMENT", "TRUE NEUTRAL", "DONE"),
	play(200),
	...clicks("ABILITIES", "DONE"),
	play(200),
	click("SKILLS"),
];
/** A human of the best abilities, bound to no alignment, may take any second class. */
const DUAL_CLASS = [
	{
		run: (g) => {
			const nature = [
				[231, 1],
				[217, 0x22],
			];
			const best = [36, 38, 39, 40, 41, 42].map((stat) => [stat, 18]);
			for (const [stat, value] of [...nature, ...best]) g.pcs[0].setBase(stat, value);
		},
	},
	key("r"),
	play(300),
	click("DUAL-CLASS"),
	play(300),
];

/** The question mark on the left panel. */
const HELP = [39, 592];
const options = (...pages) => [key("o"), play(200), ...clicks(...pages), ...settle()];

const WINDOWS = [
	w("bg2-movies", "The films seen so far", null, [
		key("Escape"),
		click(11, 1),
		play(1500),
		key("Escape"),
		play(1500),
		click("MOVIES"),
		...settle(),
	]),
	w("bg2-menu-campaign", "The choice of campaign", null, [key("Escape"), play(1500), ...settle()]),
	w("bg2-menu-soa", "Shadows of Amn: single player and the rest", null, [
		...NEW_GAME.slice(0, 5),
		...settle(),
	]),
	w("bg2-menu-single", "New game, load game, tutorial", null, [
		...NEW_GAME.slice(0, 6),
		...settle(),
	]),
	w("bg2-create-start", "A new character: nothing chosen yet", null, [...NEW_GAME, ...settle()]),
	w("bg2-create-gender", "Gender", null, [...NEW_GAME, click("GENDER"), click(1, 3), ...settle()]),
	w("bg2-create-portrait", "The choice of portrait", null, [...NEW_GAME, ...GENDER, ...settle()]),
	w("bg2-create-own-portrait", "A portrait of one's own", null, [
		...NEW_GAME,
		...GENDER,
		click("CUSTOM"),
		...settle(),
	]),
	w("bg2-create-overview", "The portrait on the overview", null, [
		...NEW_GAME,
		...GENDER,
		...PORTRAIT,
		...settle(),
	]),
	w("bg2-create-race", "Race", null, [
		...NEW_GAME,
		...GENDER,
		...PORTRAIT,
		...clicks("RACE", "HALF-ELF"),
		...settle(),
	]),
	w("bg2-create-class", "Class", null, [
		...NEW_GAME,
		...GENDER,
		...PORTRAIT,
		...RACE,
		click("CLASS"),
		...settle(),
	]),
	w("bg2-create-kit", "The kits of a fighter", null, [
		...NEW_GAME,
		...GENDER,
		...PORTRAIT,
		...RACE,
		...clicks("CLASS", "FIGHTER"),
		...settle(),
	]),
	w("bg2-create-school", "The schools of a mage", null, [
		...NEW_GAME,
		...GENDER,
		...PORTRAIT,
		...RACE,
		...CLASS,
		...settle(),
	]),
	w("bg2-create-skills", "The skills of a thief", null, [
		...NEW_GAME,
		...newcomer("THIEF"),
		...settle(),
	]),
	w("bg2-create-proficiencies", "The weapons of a fighter", null, [
		...NEW_GAME,
		...newcomer("FIGHTER"),
		...settle(),
	]),
	w("bg2-record", "Character record", "companions", [key("r"), ...settle()]),
	w("bg2-record-mage", "The record of a mage", "companions", [select(4), key("r"), ...settle()]),
	w("bg2-record-information", "What a character has done", "companions", [
		key("r"),
		play(200),
		click("INFORMATION"),
		...settle(),
	]),
	w("bg2-customize", "Customize", "companions", [
		key("r"),
		play(200),
		click("CUSTOMIZE"),
		...settle(),
	]),
	w("bg2-customize-portrait", "Another portrait", "companions", [
		key("r"),
		play(200),
		...clicks("CUSTOMIZE", "APPEARANCE"),
		...settle(),
	]),
	w("bg2-customize-colors", "Other colors", "companions", [
		key("r"),
		play(200),
		...clicks("CUSTOMIZE", "COLORS"),
		...settle(),
	]),
	w("bg2-customize-sounds", "Another voice", "companions", [
		key("r"),
		play(200),
		...clicks("CUSTOMIZE", "SOUNDS"),
		...settle(),
	]),
	w("bg2-customize-script", "Another script", "companions", [
		key("r"),
		play(200),
		...clicks("CUSTOMIZE", "SCRIPT"),
		...settle(),
	]),
	w("bg2-customize-biography", "Biography", "companions", [
		key("r"),
		play(200),
		...clicks("CUSTOMIZE", "BIOGRAPHY"),
		...settle(),
	]),
	w("bg2-export", "Export a character", "companions", [
		key("r"),
		play(200),
		click("EXPORT"),
		...settle(),
	]),
	w("bg2-reform-party", "Reform the party", "companions", [
		key("r"),
		play(200),
		click("REFORM PARTY"),
		...settle(),
	]),
	w("bg2-dual-class", "A human may take a second class", "level-up", [...DUAL_CLASS, ...settle()]),
	w("bg2-dual-class-proficiencies", "The weapons of the second class", "level-up", [
		...DUAL_CLASS,
		...clicks("CLASS", "THIEF", "DONE"),
		play(200),
		click(5, 4),
		...settle(),
	]),
	w("bg2-level-up", "A level gained: points to spend", "level-up", [
		key("r"),
		play(200),
		click("LEVEL UP"),
		...settle(),
	]),
	w("bg2-level-up-skills", "A thief's level: skills and weapons", "level-up", [
		select(3),
		key("r"),
		play(200),
		click("LEVEL UP"),
		...settle(),
	]),
	w("bg2-inventory", "Inventory, with a loaded pack", "full-packs", [key("i"), ...settle()]),
	w("bg2-inventory-sick", "Inventory of someone with many effects", "status-effects", [
		key("i"),
		...settle(),
	]),
	w("bg2-item", "What an item is", "full-packs", [
		key("i"),
		play(300),
		{ right: { win: 2, id: 11 } },
		...settle(),
	]),
	// a story, two lists with a detail each, and rows of numbers (DESCTEXT-1)
	w("bg2-item-magic", "What a magic axe is", "full-packs", [
		{
			run: (g) => {
				const { inventory } = g.pcs[0];
				const slot = inventory.Slots.findIndex((item) => item?.ItemResRef === "SW2H01");
				inventory.Slots[slot] = null;
				inventory.addSlotItemRes("AX1H07", slot, 1, 0, 0);
				inventory.Slots[slot].Flags |= 1; // identified
			},
		},
		key("i"),
		play(300),
		{ right: { win: 2, id: 30 } },
		...settle(),
	]),
	w("bg2-mage-book", "Mage book", "companions", [select(4), key("w"), ...settle()]),
	w("bg2-priest-book", "Priest scroll", "companions", [select(4), key("p"), ...settle()]),
	w("bg2-no-spells", "The mage book of a fighter", "companions", [key("w"), ...settle()]),
	w("bg2-journal", "Journal", "journal-and-time", [key("j"), ...settle()]),
	w("bg2-area-map", "Area map", "promenade-day", [explore, key("m"), ...settle()]),
	w("bg2-world-map", "World map", "umar-hills", [
		key("m"),
		play(300),
		{ click: [1043, 88] },
		...settle(),
	]),
	w("bg2-help", "Help: the buttons of the side panels", "promenade-day", [
		{ click: HELP },
		...settle(),
	]),
	w("bg2-help-actions", "Help: the action bar of a thief", "promenade-day", [
		select(3),
		play(200),
		{ click: HELP },
		play(200),
		{ click: [1065, 203] },
		...settle(),
	]),
	w("bg2-options", "Options", "promenade-day", options()),
	w("bg2-options-graphics", "Graphics options", "promenade-day", options("GRAPHICS")),
	w("bg2-options-sound", "Sound options", "promenade-day", options("SOUND")),
	w("bg2-options-gameplay", "Gameplay options", "promenade-day", options("GAMEPLAY")),
	w("bg2-options-feedback", "Feedback options", "promenade-day", options("GAMEPLAY", "FEEDBACK")),
	w(
		"bg2-options-autopause",
		"Auto-pause options",
		"promenade-day",
		options("GAMEPLAY", "AUTO-PAUSE"),
		{
			firstRun: true,
		},
	),
	w("bg2-options-keys", "Key bindings", "promenade-day", options("GAMEPLAY", "ASSIGN KEYS")),
	w("bg2-options-gemrb", "The engine's own options", "promenade-day", options("GEMRB OPTIONS")),
	w(
		"bg2-options-hidden",
		"Hidden settings",
		"promenade-day",
		options("GEMRB OPTIONS", "HIDDEN OPTIONS"),
	),
	w("bg2-save-game", "Save game", "promenade-day", options("SAVE GAME")),
	w("bg2-load-game", "Load game", "promenade-day", options("LOAD GAME")),
	w("bg2-quit", "Leave the game?", "promenade-day", options("QUIT GAME")),
	w("bg2-shop", "Buying and selling", "shop-rich", [...store("RIBALD"), ...settle()]),
	w("bg2-shop-poor", "A shop without money", "shop-poor", [...store("ROGER"), ...settle()]),
	w("bg2-temple", "Healing at a temple", "temple-wounded", [...store("BHELM"), ...settle()]),
	w("bg2-inn", "Rooms at an inn", "tavern", [...store("BINNKEEP"), ...settle()]),
	w("bg2-bag", "A bag, opened from the pack", "full-packs", [
		select(2),
		key("i"),
		play(300),
		{ right: { win: 2, id: 35 } },
		play(2500),
		...settle(),
	]),
	w("bg2-dead-member", "The inventory of someone dead", "dead-member", [key("i"), ...settle()]),
];

const place = (id, title, save, steps = []) =>
	g(id, title, save, [explore, ...steps, ...settle(3000)]);
/** A place whose chapter opens with a film, or with text, when the party comes in: skip it. */
const arrive = [play(4000), key("Escape"), play(2000)];
const fight = (number, title, ms = 5000) =>
	g(`bg2-fight-${number}`, title, `fight-${number}`, [
		explore,
		...settle(ms),
		{ talk: ms }, // somebody has a word first in some of them
	]);

const GAMEPLAY = [
	g(
		"bg2-party-passage",
		"A companion steps aside and returns",
		"promenade-day",
		[
			explore,
			STAND_STILL,
			{
				run: (g) => {
					const [walker, companion] = g.pcs;
					const { x, y } = walker.Pos;
					const Point = walker.Pos.constructor;
					const middle = new Point(x, y + 100);
					// Leave the path clear except for the one companion under test.
					for (const [i, other] of g.pcs.slice(2).entries())
						other.moveTo(new Point(x - 100 + i * 70, y - 100));
					g.center(middle);
					g.select(walker, companion);
					walker.moveTo(new Point(x - 116, middle.y));
					companion.moveTo(middle);
					walker.walkTo(new Point(x + 116, middle.y));
				},
			},
		],
		{ moments: [70, 260, 440, 600, 720, 840, 960, 1080, 1300, 1500, 1750, 2200] },
	),
	g(
		"bg2-projectile-glow",
		"A round projectile glow over the Docks at night",
		"docks-night",
		[
			explore,
			STAND_STILL,
			{
				run: (g) => {
					const caster = g.pcs[0];
					const { x, y } = caster.Pos;
					const Point = caster.Pos.constructor;
					const light = g.eng.projectileServer.getProjectileByName("BGLRY");
					if (!light?.LightZ) throw new Error("BGLRY needs its BG2:EE light");
					g.center(new Point(x, y + 90));
					light.setCaster(caster.getGlobalID(), 10);
					g.area.addProjectile(light, new Point(x - 180, y + 90), new Point(x + 180, y + 90));
				},
			},
		],
		{ moments: [20, 55, 90, 125, 160, 195, 230, 265, 300, 335, 400, 500] },
	),

	place("bg2-promenade-day", "Waukeen's Promenade by day", "promenade-day"),
	place("bg2-promenade-night", "The same at night", "promenade-night"),
	place("bg2-dungeon", "Irenicus' dungeon", "dungeon-start"),
	place("bg2-slums", "The Slums", "slums"),
	place("bg2-docks-night", "The Docks at night, with water", "docks-night"),
	place("bg2-government", "The Government District", "government"),
	place("bg2-tavern", "Inside the Copper Coronet", "tavern", [look(0, -60)]),
	place("bg2-umar-hills", "The Umar Hills, behind trees and roofs", "umar-hills"),
	place("bg2-trademeet", "Trademeet", "trademeet", [look(-60, 60)]),
	place("bg2-asylum", "Spellhold", "asylum"),
	place("bg2-underdark", "The Underdark", "underdark", arrive),
	place("bg2-ust-natha", "Ust Natha", "ust-natha"),
	place("bg2-graveyard-night", "The Graveyard at night", "graveyard-night"),
	place("bg2-tree-of-life", "The Tree of Life", "tree-of-life"),
	place("bg2-watchers-keep", "Watcher's Keep", "watchers-keep", arrive),
	place("bg2-pocket-plane", "The pocket plane", "tob-pocket-plane"),
	place("bg2-black-pits", "The Black Pits", "black-pits"),
	place("bg2-nine-hells", "The Nine Hells", "hell", [...arrive, look(0, 60)]),
	g("bg2-chapter-text", "A chapter opens with text", "suldanessellar", [
		play(4000),
		key("Escape"),
		...settle(16_000),
	]),
	g("bg2-tab-names", "Names, doors and containers while Tab is held", "promenade-day", [
		explore,
		...settle(1000),
		{ hold: "Tab" },
		play(300),
	]),
	g("bg2-zoomed-in", "The world at a closer look", "promenade-day", [
		explore,
		{ mouse: [640, 330] },
		...Array(8).fill({ wheel: -100 }), // a turn is one step of 27
		...settle(1000),
	]),
	g("bg2-paused", "Paused", "tavern", [
		explore,
		play(1000),
		{ run: (g) => g.pause() },
		...settle(300),
	]),
	g("bg2-status-effects", "Portraits with many states", "status-effects", settle(1500)),
	g("bg2-dead-comrade", "A dead comrade in the portrait bar", "dead-member", settle(1500)),
	g("bg2-dialog-red-dragon", "Firkraag speaks", "red-dragon", [
		explore,
		look(60, -70),
		...settle(2500),
	]),
	g("bg2-dialog-silver-dragon", "Adalon speaks", "silver-dragon", [
		explore,
		look(90, -60),
		act(0, 'StartDialogNoSet("udsilver")'),
		...settle(4000),
	]),
	g("bg2-dialog-elven-camp", "The elven camp: a general speaks", "elven-camp", [
		...arrive,
		explore,
		...settle(5000),
	]),
	g("bg2-saradush-siege", "The siege of Saradush", "tob-saradush", settle(5000)),
	g("bg2-beholders", "Beholders", "beholders", [explore, look(-60, -140), ...settle(5000)]),
	g("bg2-creature-art", "Creatures whose art the game's own files name", "umar-hills", [
		explore,
		play(500),
		{
			run: [
				(g, rows) => {
					for (const pc of g.pcs) pc.clearActions(0);
					const { x, y } = g.pcs[0].Pos;
					for (const [r, names] of rows.entries())
						for (const [i, name] of names.entries()) {
							const at = `${x + 95 * i - 320}.${y + 70 + 110 * r}`;
							g.act(g.pcs[i % g.pcs.length], `CreateCreature("${name}",[${at}],S)`);
						}
				},
				[
					// a deva, a fallen planetar, an efreeti, a specter and two golems
					["devagood", "ohbcel01", "sumefree", "ohbdenna", "ohbgol03", "golbur01"],
					// a skeleton, women among the dwarves (cleric, thief and mage), two thieves
					["endske01", "bdprst01", "e31", "dopmag01", "c6alyra", "genth02"],
				],
			],
		},
		look(0, 100),
		play(100),
		// they are here to be looked at: nobody talks or fights
		{
			run: (g) => {
				for (const a of g.area.actors)
					if (!a.InParty) for (let i = 0; i < 8; i++) a.setScript("", i, false);
			},
		},
		...settle(1500),
	]),
	g("bg2-ice-and-fire", "Salamanders and ice mephits", "ice-and-fire", [
		explore,
		look(0, -120),
		...settle(5000),
	]),
	g("bg2-sewer-ambush", "Kobolds in the sewers", "sewer-ambush", [
		explore,
		look(20, -160),
		...settle(4500),
	]),
	g("bg2-keep-trolls", "Trolls in the keep", "keep-trolls", [
		explore,
		look(40, -60),
		...settle(4500),
	]),
	cast(
		"bg2-cast-fireball",
		"A fireball",
		"keep-trolls",
		4,
		"ForceSpell([EVILCUTOFF],WIZARD_FIREBALL)",
	),
	cast(
		"bg2-cast-lightning",
		"Lightning",
		"keep-trolls",
		4,
		"ForceSpell([EVILCUTOFF],WIZARD_LIGHTNING_BOLT)",
	),
	cast("bg2-cast-web", "A web", "keep-trolls", 4, "ForceSpell([EVILCUTOFF],WIZARD_WEB)"),
	cast(
		"bg2-cast-cloudkill",
		"A cloud of poison",
		"keep-trolls",
		4,
		"ForceSpell([EVILCUTOFF],WIZARD_CLOUDKILL)",
	),
	cast("bg2-cast-stoneskin", "Stone skin", "tavern", 4, "ForceSpell(Myself,WIZARD_STONE_SKIN)"),
	cast("bg2-cast-bless", "A blessing", "tavern", 1, "ForceSpell(Myself,CLERIC_BLESS)"),
	fight(1, "A random fight, number 1"),
	fight(2, "A random fight, number 2"),
	fight(3, "A random fight, number 3"),
	fight(4, "A random fight, number 4"),
	fight(5, "A random fight, number 5"),
	fight(7, "A random fight, number 7"),
	fight(11, "A random fight, number 11"),
	fight(23, "A random fight, number 23", 9000),
	fight(31, "A random fight, number 31"),
	fight(42, "A random fight, number 42"),
];

/**
 * Fights with two spells each: the number of the fight, then who casts what at whom. The mage throws the first
 * and the priest, a second later, the next. "foe" is the nearest enemy, "me" the caster.
 */
const SPELL_FIGHTS = [
	[1, "WIZARD_FIREBALL", "foe", "CLERIC_CALL_LIGHTNING", "foe"],
	[1, "WIZARD_CHROMATIC_ORB", "foe", "CLERIC_HOLD_PERSON", "foe"],
	[1, "WIZARD_SLEEP", "foe", "CLERIC_DISPEL_MAGIC", "foe"],
	[1, "WIZARD_OTILUKES_RESILIENT_SPHERE", "foe", "CLERIC_INSECT_PLAGUE", "foe"],
	[1, "WIZARD_DISINTEGRATE", "foe", "CLERIC_BOLT_OF_GLORY", "foe"],
	[1, "WIZARD_MORDENKAINENS_SWORD", "me", "CLERIC_HOLY_WORD", "me"],
	[1, "WIZARD_COMET", "foe", "CLERIC_SYMBOL_STUN", "foe"],
	[2, "WIZARD_AGANNAZAR_SCORCHER", "foe", "CLERIC_DRAW_UPON_HOLY_MIGHT", "me"],
	[2, "WIZARD_GREASE", "foe", "CLERIC_BLESS", "me"],
	[2, "WIZARD_SKULL_TRAP", "foe", "CLERIC_SUMMON_INSECTS", "foe"],
	[2, "WIZARD_CONFUSION", "foe", "CLERIC_IRONSKIN", "me"],
	[2, "WIZARD_FLESH_TO_STONE", "foe", "CLERIC_HEAL", "me"],
	[2, "WIZARD_PROJECT_IMAGE", "me", "CLERIC_NATURE_BEAUTY", "me"],
	[2, "WIZARD_TIME_STOP", "me", "CLERIC_SUMMON_DEVA", "foe"],
	[3, "WIZARD_LIGHTNING_BOLT", "foe", "CLERIC_FLAME_STRIKE", "foe"],
	[3, "WIZARD_MELF_ACID_ARROW", "foe", "CLERIC_CURE_LIGHT_WOUNDS", "me"],
	[3, "WIZARD_SLOW", "foe", "CLERIC_RIGID_THINKING", "foe"],
	[3, "WIZARD_TELEPORT_FIELD", "foe", "CLERIC_CHAMPIONS_STRENGTH", "me"],
	[3, "WIZARD_TENSERS_TRANSFORMATION", "me", "CLERIC_PHYSICAL_MIRROR", "me"],
	[3, "WIZARD_INCENDIARY_CLOUD", "foe", "CLERIC_STORM_OF_VENGEANCE", "foe"],
	[4, "WIZARD_ICE_STORM", "foe", "CLERIC_ENTANGLE", "foe"],
	[4, "WIZARD_FLAME_ARROW", "foe", "CLERIC_CHARM_PERSON", "foe"],
	[4, "WIZARD_HASTE", "me", "CLERIC_DEFENSIVE_HARMONY", "me"],
	[4, "WIZARD_BREACH", "foe", "CLERIC_MAGIC_RESISTANCE", "me"],
	[4, "WIZARD_CONJURE_FIRE_ELEMENTAL", "foe", "CLERIC_PIXIE_DUST", "me"],
	[4, "WIZARD_ABI_DALZIMS_HORRID_WILTING", "foe", "CLERIC_GLOBE_OF_BLADES", "me"],
	[5, "WIZARD_CONE_OF_COLD", "foe", "CLERIC_SILENCE_15_FOOT", "foe"],
	[5, "WIZARD_WEB", "foe", "CLERIC_WRITHING_FOG", "foe"],
	[5, "WIZARD_MIRROR_IMAGE", "me", "CLERIC_SPIRIT_FIRE", "foe"],
	[5, "WIZARD_HOLD_MONSTER", "foe", "CLERIC_GREATER_COMMAND", "foe"],
	[5, "WIZARD_DELAYED_BLAST_FIREBALL", "foe", "CLERIC_FIRE_STORM", "foe"],
	[5, "WIZARD_MAZE", "foe", "CLERIC_IMPLOSION", "foe"],
	[7, "WIZARD_BURNING_HANDS", "foe", "CLERIC_COMMAND", "foe"],
	[7, "WIZARD_STINKING_CLOUD", "foe", "CLERIC_GLYPH_OF_WARDING", "foe"],
	[7, "WIZARD_FIRE_SHIELD_BLUE", "me", "CLERIC_POISON", "foe"],
	[7, "WIZARD_SUN_FIRE", "me", "CLERIC_RIGHTEOUS_MAGIC", "me"],
	[7, "WIZARD_PRISMATIC_SPRAY", "foe", "CLERIC_SUNRAY", "me"],
	[7, "WIZARD_BIGBYS_CLENCHED_FIST", "foe", "CLERIC_AURA_OF_FLAMING_DEATH", "me"],
	[11, "WIZARD_COLOR_SPRAY", "foe", "CLERIC_DOOM", "foe"],
	[11, "WIZARD_GLITTERDUST", "foe", "CLERIC_HOLY_SMITE", "foe"],
	[11, "WIZARD_FIRE_SHIELD_RED", "me", "CLERIC_HOLY_POWER", "me"],
	[11, "WIZARD_DEATH_FOG", "foe", "CLERIC_BLADE_BARRIER", "me"],
	[11, "WIZARD_FINGER_OF_DEATH", "foe", "CLERIC_CREEPING_DOOM", "foe"],
	[11, "WIZARD_METEOR_SWARM", "foe", "CLERIC_ETHEREAL_RETRIBUTION", "foe"],
	[23, "WIZARD_MAGIC_MISSILE", "foe", "CLERIC_SPIRITUAL_HAMMER", "me"],
	[23, "WIZARD_HORROR", "foe", "CLERIC_UNHOLY_BLIGHT", "foe"],
	[23, "WIZARD_MINOR_GLOBE_OF_INVULNERABILITY", "me", "CLERIC_CLOAK_OF_FEAR", "me"],
	[23, "WIZARD_CHAIN_LIGHTNING", "foe", "CLERIC_FALSE_DAWN", "me"],
	[23, "WIZARD_SPHERE_OF_CHAOS", "foe", "CLERIC_EARTHQUAKE", "foe"],
	[23, "WIZARD_DRAGONS_BREATH", "foe", "CLERIC_SHIELD_OF_THE_ARCHONS", "me"],
];
const plainName = (spell) => {
	const words = spell
		.replace(/^(WIZARD|CLERIC)_/, "")
		.replaceAll("_", " ")
		.toLowerCase();
	return words[0].toUpperCase() + words.slice(1);
};
const spellFight = ([number, first, firstAt, second, secondAt]) => ({
	...scene("spells")(
		`bg2-spell-${first
			.replace(/^WIZARD_/, "")
			.replaceAll("_", "-")
			.toLowerCase()}`,
		`${plainName(first)}, and ${plainName(second).toLowerCase()}`,
		`fight-${number}`,
		[
			explore,
			...settle(500),
			{ talk: 100 },
			{
				run: [
					(g, spells) => {
						const foe = g.nearestFoe(g.pcs[2]);
						const [mage, priest] = [g.pcs[2], g.pcs[1]];
						foe.setScriptName("ReleaseFoe"); // the one in view, not the one the script language would pick
						g.center({ x: (mage.Pos.x + foe.Pos.x) / 2, y: (mage.Pos.y + foe.Pos.y) / 2 });
						const cast = (actor, [spell, at]) => {
							actor.clearActions(0);
							const target = at === "me" ? "Myself" : '"ReleaseFoe"';
							g.act(actor, `ForceSpell(${target},${spell})`);
						};
						cast(mage, spells[0]);
						cast(priest, spells[1]);
					},
					[
						[first, firstAt],
						[second, secondAt],
					],
				],
			},
		],
	),
	moments: MOMENTS,
});

export const BG2EE = [...WINDOWS, ...GAMEPLAY, ...SPELL_FIGHTS.map(spellFight)];
