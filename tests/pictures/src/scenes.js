// SPDX-License-Identifier: GPL-2.0-or-later
// The scenes of the picture check (check.js), in three sets: `windows` has the game's own
// windows in the states a player meets, `gameplay` has places, talk and fights, and `spells` has fights with
// two spells each, as strips of twelve moments. `bg1` is a small set of BG1:EE and Siege of Dragonspear.
//
// A scene starts from a prepared save (packages/scenarios/src/debug-save-recipes.js; `fight-<number>` is a random fight
// with that number) or, without one, from the main menu. A function in a `run` step works inside the page
// and gets the helpers `g` of stage.js; it sees nothing else of this file.
export const SETS = ["windows", "gameplay", "spells", "bg1"];
const FRAME = [1366, 768];
const scene = (set) => (id, title, save, steps, more) => ({
	set,
	id,
	title,
	save,
	steps,
	frame: FRAME,
	...more,
});
const w = scene("windows");
const g = scene("gameplay");

const key = (name) => ({ key: name });
const play = (ms) => ({ play: ms });
/** A control by its text, or by window and number. */
const click = (win, id) => ({ click: id === undefined ? win : { win, id } });
const clicks = (...texts) => texts.map((text) => click(text));
const AWAY = { mouse: [1272, 745] };
/** Let what was asked for appear, with the pointer out of the way. */
const settle = (ms = 800) => [AWAY, play(ms)];
const explore = { run: (g) => g.explore() };
/** Look at a point this far from the first member. */
const look = (x, y) => ({
	run: [(g, [x, y]) => g.center({ x: g.pcs[0].Pos.x + x, y: g.pcs[0].Pos.y + y }), [x, y]],
});
const act = (member, text) => ({ run: [(g, [i, t]) => g.act(g.pcs[i], t), [member, text]] });
const select = (member) => ({ run: [(g, i) => g.select(g.pcs[i]), member] });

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
const store = (name) => [act(0, `StartStore("${name}",Myself)`), play(2500)];
/** The question mark on the left panel. */
const HELP = [39, 592];
const options = (...pages) => [key("o"), play(200), ...clicks(...pages), ...settle()];

const WINDOWS = [
	w("movies", "The films seen so far", null, [
		key("Escape"),
		click(11, 1),
		play(1500),
		key("Escape"),
		play(1500),
		click("MOVIES"),
		...settle(),
	]),
	w("menu-campaign", "The choice of campaign", null, [key("Escape"), play(1500), ...settle()]),
	w("menu-soa", "Shadows of Amn: single player and the rest", null, [
		...NEW_GAME.slice(0, 5),
		...settle(),
	]),
	w("menu-single", "New game, load game, tutorial", null, [...NEW_GAME.slice(0, 6), ...settle()]),
	w("create-start", "A new character: nothing chosen yet", null, [...NEW_GAME, ...settle()]),
	w("create-gender", "Gender", null, [...NEW_GAME, click("GENDER"), click(1, 3), ...settle()]),
	w("create-portrait", "The choice of portrait", null, [...NEW_GAME, ...GENDER, ...settle()]),
	w("create-own-portrait", "A portrait of one's own", null, [
		...NEW_GAME,
		...GENDER,
		click("CUSTOM"),
		...settle(),
	]),
	w("create-overview", "The portrait on the overview", null, [
		...NEW_GAME,
		...GENDER,
		...PORTRAIT,
		...settle(),
	]),
	w("create-race", "Race", null, [
		...NEW_GAME,
		...GENDER,
		...PORTRAIT,
		...clicks("RACE", "HALF-ELF"),
		...settle(),
	]),
	w("create-class", "Class", null, [
		...NEW_GAME,
		...GENDER,
		...PORTRAIT,
		...RACE,
		click("CLASS"),
		...settle(),
	]),
	w("create-kit", "The kits of a fighter", null, [
		...NEW_GAME,
		...GENDER,
		...PORTRAIT,
		...RACE,
		...clicks("CLASS", "FIGHTER"),
		...settle(),
	]),
	w("create-school", "The schools of a mage", null, [
		...NEW_GAME,
		...GENDER,
		...PORTRAIT,
		...RACE,
		...CLASS,
		...settle(),
	]),
	w("create-skills", "The skills of a thief", null, [
		...NEW_GAME,
		...newcomer("THIEF"),
		...settle(),
	]),
	w("create-proficiencies", "The weapons of a fighter", null, [
		...NEW_GAME,
		...newcomer("FIGHTER"),
		...settle(),
	]),
	w("record", "Character record", "companions", [key("r"), ...settle()]),
	w("record-mage", "The record of a mage", "companions", [select(4), key("r"), ...settle()]),
	w("record-information", "What a character has done", "companions", [
		key("r"),
		play(200),
		click("INFORMATION"),
		...settle(),
	]),
	w("customize", "Customize", "companions", [key("r"), play(200), click("CUSTOMIZE"), ...settle()]),
	w("customize-portrait", "Another portrait", "companions", [
		key("r"),
		play(200),
		...clicks("CUSTOMIZE", "APPEARANCE"),
		...settle(),
	]),
	w("customize-colors", "Other colors", "companions", [
		key("r"),
		play(200),
		...clicks("CUSTOMIZE", "COLORS"),
		...settle(),
	]),
	w("customize-sounds", "Another voice", "companions", [
		key("r"),
		play(200),
		...clicks("CUSTOMIZE", "SOUNDS"),
		...settle(),
	]),
	w("customize-script", "Another script", "companions", [
		key("r"),
		play(200),
		...clicks("CUSTOMIZE", "SCRIPT"),
		...settle(),
	]),
	w("customize-biography", "Biography", "companions", [
		key("r"),
		play(200),
		...clicks("CUSTOMIZE", "BIOGRAPHY"),
		...settle(),
	]),
	w("export", "Export a character", "companions", [
		key("r"),
		play(200),
		click("EXPORT"),
		...settle(),
	]),
	w("reform-party", "Reform the party", "companions", [
		key("r"),
		play(200),
		click("REFORM PARTY"),
		...settle(),
	]),
	w("dual-class", "A human may take a second class", "level-up", [...DUAL_CLASS, ...settle()]),
	w("dual-class-proficiencies", "The weapons of the second class", "level-up", [
		...DUAL_CLASS,
		...clicks("CLASS", "THIEF", "DONE"),
		play(200),
		click(5, 4),
		...settle(),
	]),
	w("level-up", "A level gained: points to spend", "level-up", [
		key("r"),
		play(200),
		click("LEVEL UP"),
		...settle(),
	]),
	w("level-up-skills", "A thief's level: skills and weapons", "level-up", [
		select(3),
		key("r"),
		play(200),
		click("LEVEL UP"),
		...settle(),
	]),
	w("inventory", "Inventory, with a loaded pack", "full-packs", [key("i"), ...settle()]),
	w("inventory-sick", "Inventory of someone with many effects", "status-effects", [
		key("i"),
		...settle(),
	]),
	w("item", "What an item is", "full-packs", [
		key("i"),
		play(300),
		{ right: { win: 2, id: 11 } },
		...settle(),
	]),
	w("mage-book", "Mage book", "companions", [select(4), key("w"), ...settle()]),
	w("priest-book", "Priest scroll", "companions", [select(4), key("p"), ...settle()]),
	w("no-spells", "The mage book of a fighter", "companions", [key("w"), ...settle()]),
	w("journal", "Journal", "journal-and-time", [key("j"), ...settle()]),
	w("area-map", "Area map", "promenade-day", [explore, key("m"), ...settle()]),
	w("world-map", "World map", "umar-hills", [
		key("m"),
		play(300),
		{ click: [1043, 88] },
		...settle(),
	]),
	w("help", "Help: the buttons of the side panels", "promenade-day", [
		{ click: HELP },
		...settle(),
	]),
	w("help-actions", "Help: the action bar of a thief", "promenade-day", [
		select(3),
		play(200),
		{ click: HELP },
		play(200),
		{ click: [1065, 203] },
		...settle(),
	]),
	w("options", "Options", "promenade-day", options()),
	w("options-graphics", "Graphics options", "promenade-day", options("GRAPHICS")),
	w("options-sound", "Sound options", "promenade-day", options("SOUND")),
	w("options-gameplay", "Gameplay options", "promenade-day", options("GAMEPLAY")),
	w("options-feedback", "Feedback options", "promenade-day", options("GAMEPLAY", "FEEDBACK")),
	w("options-autopause", "Auto-pause options", "promenade-day", options("GAMEPLAY", "AUTO-PAUSE")),
	w("options-keys", "Key bindings", "promenade-day", options("GAMEPLAY", "ASSIGN KEYS")),
	w("save-game", "Save game", "promenade-day", options("SAVE GAME")),
	w("load-game", "Load game", "promenade-day", options("LOAD GAME")),
	w("quit", "Leave the game?", "promenade-day", options("QUIT GAME")),
	w("shop", "Buying and selling", "shop-rich", [...store("RIBALD"), ...settle()]),
	w("shop-poor", "A shop without money", "shop-poor", [...store("ROGER"), ...settle()]),
	w("temple", "Healing at a temple", "temple-wounded", [...store("BHELM"), ...settle()]),
	w("inn", "Rooms at an inn", "tavern", [...store("BINNKEEP"), ...settle()]),
	w("bag", "A bag, opened from the pack", "full-packs", [
		select(2),
		key("i"),
		play(300),
		{ right: { win: 2, id: 35 } },
		play(2500),
		...settle(),
	]),
	w("dead-member", "The inventory of someone dead", "dead-member", [key("i"), ...settle()]),
];

const place = (id, title, save, steps = []) =>
	g(id, title, save, [explore, ...steps, ...settle(3000)]);
/** A place whose chapter opens with a film, or with text, when the party comes in: skip it. */
const arrive = [play(4000), key("Escape"), play(2000)];
const fight = (number, title, ms = 5000) =>
	g(`fight-${number}`, title, `fight-${number}`, [
		explore,
		...settle(ms),
		{ talk: ms }, // somebody has a word first in some of them
	]);
/** The member casts at the nearest enemy, or at themself. */
/** Close together for casting, flight and impact, then what stays; the last one shows what has gone away again. */
// Close together around the impact: the flames of a fireball need only 300 of them to run out.
const MOMENTS = [400, 900, 1400, 1700, 1850, 2000, 2200, 2500, 3000, 4000, 5500, 7500];

/** One picture would miss the moment, so a cast is a strip, begun halfway between caster and target. */
const cast = (id, title, save, member, text, ...before) => ({
	...g(id, title, save, [
		...before,
		{ run: [(g, i) => g.pcs[i].clearActions(0), member] }, // or it waits for the last order to end
		explore,
		AWAY,
		{
			run: [
				(g, [i, self]) => {
					const from = g.pcs[i].Pos;
					const to = self ? from : g.nearestFoe(g.pcs[i]).Pos;
					g.center({ x: (from.x + to.x) / 2, y: (from.y + to.y) / 2 });
				},
				[member, text.includes("Myself")],
			],
		},
		act(member, text),
	]),
	moments: MOMENTS,
});

/** Nobody does anything of their own accord. */
const STAND_STILL = {
	run: (g) => {
		for (const a of g.area.actors) {
			a.clearActions(0);
			for (let i = 0; i < 8; i++) a.setScript("", i, false);
		}
	},
};

const GAMEPLAY = [
	place("promenade-day", "Waukeen's Promenade by day", "promenade-day"),
	place("promenade-night", "The same at night", "promenade-night"),
	place("dungeon", "Irenicus' dungeon", "dungeon-start"),
	place("slums", "The Slums", "slums"),
	place("docks-night", "The Docks at night, with water", "docks-night"),
	place("government", "The Government District", "government"),
	place("tavern", "Inside the Copper Coronet", "tavern", [look(0, -60)]),
	place("umar-hills", "The Umar Hills, behind trees and roofs", "umar-hills"),
	place("trademeet", "Trademeet", "trademeet", [look(-60, 60)]),
	place("asylum", "Spellhold", "asylum"),
	place("underdark", "The Underdark", "underdark", arrive),
	place("ust-natha", "Ust Natha", "ust-natha"),
	place("graveyard-night", "The Graveyard at night", "graveyard-night"),
	place("tree-of-life", "The Tree of Life", "tree-of-life"),
	place("watchers-keep", "Watcher's Keep", "watchers-keep", arrive),
	place("pocket-plane", "The pocket plane", "tob-pocket-plane"),
	place("black-pits", "The Black Pits", "black-pits"),
	place("nine-hells", "The Nine Hells", "hell", [...arrive, look(0, 60)]),
	g("chapter-text", "A chapter opens with text", "suldanessellar", [
		play(4000),
		key("Escape"),
		...settle(16_000),
	]),
	g("tab-names", "Names, doors and containers while Tab is held", "promenade-day", [
		explore,
		...settle(1000),
		{ hold: "Tab" },
		play(300),
	]),
	g("zoomed-in", "The world at a closer look", "promenade-day", [
		explore,
		{ mouse: [640, 330] },
		...Array(8).fill({ wheel: -100 }), // a turn is one step of 27
		...settle(1000),
	]),
	g("paused", "Paused", "tavern", [explore, play(1000), { run: (g) => g.pause() }, ...settle(300)]),
	g("status-effects", "Portraits with many states", "status-effects", settle(1500)),
	g("dead-comrade", "A dead comrade in the portrait bar", "dead-member", settle(1500)),
	g("dialog-red-dragon", "Firkraag speaks", "red-dragon", [
		explore,
		look(60, -70),
		...settle(2500),
	]),
	g("dialog-silver-dragon", "Adalon speaks", "silver-dragon", [
		explore,
		look(90, -60),
		act(0, 'StartDialogNoSet("udsilver")'),
		...settle(4000),
	]),
	g("dialog-elven-camp", "The elven camp: a general speaks", "elven-camp", [
		...arrive,
		explore,
		...settle(5000),
	]),
	g("saradush-siege", "The siege of Saradush", "tob-saradush", settle(5000)),
	g("beholders", "Beholders", "beholders", [explore, look(-60, -140), ...settle(5000)]),
	g("creature-art", "Creatures whose art the game's own files name", "umar-hills", [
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
	g("ice-and-fire", "Salamanders and ice mephits", "ice-and-fire", [
		explore,
		look(0, -120),
		...settle(5000),
	]),
	g("sewer-ambush", "Kobolds in the sewers", "sewer-ambush", [
		explore,
		look(20, -160),
		...settle(4500),
	]),
	g("keep-trolls", "Trolls in the keep", "keep-trolls", [explore, look(40, -60), ...settle(4500)]),
	cast("cast-fireball", "A fireball", "keep-trolls", 4, "ForceSpell([EVILCUTOFF],WIZARD_FIREBALL)"),
	cast(
		"cast-lightning",
		"Lightning",
		"keep-trolls",
		4,
		"ForceSpell([EVILCUTOFF],WIZARD_LIGHTNING_BOLT)",
	),
	cast("cast-web", "A web", "keep-trolls", 4, "ForceSpell([EVILCUTOFF],WIZARD_WEB)"),
	cast(
		"cast-cloudkill",
		"A cloud of poison",
		"keep-trolls",
		4,
		"ForceSpell([EVILCUTOFF],WIZARD_CLOUDKILL)",
	),
	cast("cast-stoneskin", "Stone skin", "tavern", 4, "ForceSpell(Myself,WIZARD_STONE_SKIN)"),
	cast("cast-bless", "A blessing", "tavern", 1, "ForceSpell(Myself,CLERIC_BLESS)"),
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
		`spell-${first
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

const one = (id, title, save, steps, more) =>
	scene("bg1")(id, title, save, steps, { ...more, game: "bg1" });
/** BG1:EE has windows, colors and creatures of its own; what it shares with BG2:EE is seen above. */
const BG1 = [
	one("bg1-menu", "BG1:EE: the main menu", null, [key("Escape"), play(1500), ...settle()]),
	one("bg1-inventory", "BG1:EE: inventory", "bg1-candlekeep", [key("i"), ...settle()]),
	one("bg1-record", "BG1:EE: character record", "bg1-candlekeep", [key("r"), ...settle()]),
	one("bg1-mage-book", "BG1:EE: the book of a mage", "bg1-candlekeep", [
		select(2),
		key("w"),
		...settle(),
	]),
	one("bg1-area-map", "BG1:EE: the map of the area", "bg1-candlekeep", [
		explore,
		key("m"),
		...settle(),
	]),
	one("bg1-options", "BG1:EE: options", "bg1-candlekeep", [key("o"), ...settle()]),
	one(
		"bg1-candlekeep",
		"BG1:EE: Candlekeep, after the text of the first chapter",
		"bg1-candlekeep",
		[
			explore,
			play(1000),
			click("DONE"), // the text of the first chapter
			...settle(3000),
		],
	),
	one(
		"bg1-friendly-arm-night",
		"BG1:EE: the Friendly Arm Inn at night, and a stranger",
		"bg1-friendly-arm-night",
		[
			play(1000),
			key("Escape"), // the film of the first visit
			play(500),
			explore,
			...settle(3000),
		],
	),
	one("bg1-nashkel", "BG1:EE: Nashkel, where a guard asks who comes", "bg1-nashkel", [
		explore,
		...settle(3000),
	]),
	{
		...cast(
			"bg1-cast-lightning",
			"BG1:EE: lightning, which the game describes in another way",
			"bg1-gnolls",
			2,
			"ForceSpell([EVILCUTOFF],WIZARD_LIGHTNING_BOLT)",
			STAND_STILL,
		),
		set: "bg1",
		game: "bg1",
	},
	one("sod-clearing", "Siege of Dragonspear: a clearing, trees and a ruin", "sod-clearing", [
		explore,
		...settle(3000),
	]),
];

/** A few that touch every part of the drawing, for a look before a commit (`npm run release:check -- --short`). */
export const SHORT = [
	"menu-soa", // the start menu
	"record", // letters, and a paperdoll in its colors
	"inventory",
	"mage-book",
	"customize-script", // a list with a scroll bar
	"area-map",
	"promenade-day",
	"zoomed-in",
	"docks-night", // water, and the colors of the night
	"umar-hills", // creatures behind trees and roofs, and fog
	"dialog-red-dragon",
	"cast-fireball", // projectiles, light, and what blends
	"fight-7",
];

export const SCENES = [...WINDOWS, ...GAMEPLAY, ...SPELL_FIGHTS.map(spellFight), ...BG1];
