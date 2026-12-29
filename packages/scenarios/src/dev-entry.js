// SPDX-License-Identifier: GPL-2.0-or-later
// Host dev entries (mechanics/runtime/boot-order.md §3): the recipes the engine's DevStart/DevSetup chain
// (GemRB's demo/Start.py + demo/SetupGame.py) runs for `?save=`, `?debug=1`, `?chargen=0` and
// `?hero=random`. A recipe only says which party or which save; DevStart/DevSetup raise the
// flags, and HandleFlags' QF_ENTERGAME enters the game exactly as a real start does.

import {
	ADIRF,
	colorStatsFromPortrait,
	IE,
	LOG_LEVEL,
	mainLogger,
	saveStats,
} from "@gemrb-js/engine";
import { trainMember } from "./debug-training.js";
import { rollRandomHero } from "./random-hero.js";

/** Where each member stands of a prepared party around its place, and which way they face (0 is south, 4 west,
 * 8 north, 12 east): a loose group in conversation, not a block of pieces. */
const STANDING = [
	[0, 0, 14],
	[78, 34, 5],
	[-58, 52, 11],
	[44, 88, 7],
	[-96, -18, 13],
	[118, -30, 3],
];

/** Put member `index` of a prepared party in its place of the group; the engine moves it to the
 * nearest free ground. */
export function standApart(pc, at, index) {
	const [dx, dy, facing] = STANDING[index % STANDING.length];
	pc.setPosition({ x: at.x + dx, y: at.y + dy }, true, 0);
	pc.setOrientation(facing, false);
}

/** The place where a new campaign begins: START names the row of STARTARE for this game (Game.cpp:396–434). */
export function startArea(eng) {
	const row = eng.cache.peekTable("START")?.getField("NORMAL", "AREA") ?? "START_AREA";
	return eng.cache.peekTable("STARTARE")?.getRow(row)?.[0];
}

/** Where a party stands that comes from nowhere. */
function arrivalAt(eng, map) {
	if (map.getScriptName().toUpperCase() !== startArea(eng)?.toUpperCase())
		// Map::MoveToNewArea (Map.cpp:258–354): the first entrance there is. Without any, ADIRF_CENTER ("not in the
		// original engine", Map.h:109) takes the middle.
		return map.resolveEntrance(map.entrances?.[0]?.name ?? "", ADIRF.CENTER).pos;
	const table = eng.cache.peekTable("STARTARE");
	const [x, y] = ["START_XPOS", "START_YPOS"].map((row) =>
		Number.parseInt(table.getRow(row)?.[0] ?? "0", 10),
	);
	const { XCellCount = 0, YCellCount = 0 } = map.tileMap ?? {};
	return { x: x || XCellCount * 32, y: y || YCellCount * 32 };
}

/** Puts the party of the debug tools into a place that no story has brought it to. */
export function arrangeDebugParty(eng, map) {
	const at = arrivalAt(eng, map);
	eng.game.pcs.forEach((pc, i) => {
		map.addActor(pc, true);
		standApart(pc, at, i);
	});
}

/** Gold the `?debug=1` preview party starts with (host harness convenience, owner
 * request — shops/identify/temples need money; never applied to a real campaign). */
export const DEBUG_PARTY_GOLD = 9000;
// Debug harness only (owner request, r2280): a mixed level-7 party of five — the race,
// class, alignment, ability, spell and item picks a player could make in chargen, using
// stock resrefs shared by BG:EE, BG2:EE and IWD:EE, placed by the chargen gear law. Each member runs the stock party-AI
// script SCRPDESC.2da describes for its class (scripts/*.BS), so with party AI on the
// party fights back on its own. Races and alignments are RACE.IDS / ALIGNMEN.IDS values.
export const DEBUG_PARTY = [
	{
		name: "Brogan",
		portrait: "GENDWRF",
		classId: 2, // FIGHTER
		race: 4, // DWARF
		sex: 1,
		alignment: 0x11, // LAWFUL_GOOD
		abilities: { str: 18, strextra: 76, dex: 15, con: 17, int: 9, wis: 10, chr: 8 },
		items: [
			{ ref: "HAMM01", slot: "WEAPON" }, // War Hammer
			{ ref: "PLAT01", slot: "ARMOUR" }, // Plate Mail Armor
			{ ref: "SHLD05", slot: "SHIELD" }, // Large Shield
			{ ref: "HELM01", slot: "HELM" }, // Helmet
			{ ref: "POTN08", slot: "ITEM" }, // Potion of Healing
			{ ref: "POTN52", slot: "ITEM" }, // Potion of Extra Healing
		],
		spells: [],
		proficiencies: [
			IE.IE_PROFICIENCYWARHAMMER,
			IE.IE_PROFICIENCYWARHAMMER,
			IE.IE_PROFICIENCYSWORDANDSHIELD,
			IE.IE_PROFICIENCYSWORDANDSHIELD,
			IE.IE_PROFICIENCYSHORTSWORD,
			IE.IE_PROFICIENCYSHORTSWORD,
			IE.IE_PROFICIENCYWARHAMMER,
			IE.IE_PROFICIENCYWARHAMMER,
			IE.IE_PROFICIENCYSHORTSWORD,
			IE.IE_PROFICIENCYWARHAMMER,
			IE.IE_PROFICIENCYSHORTSWORD,
		],
		script: "FIGHTER1", // PALADIN MELEE
	},
	{
		name: "Aelis",
		portrait: "WOMAN1",
		classId: 3, // CLERIC
		race: 1, // HUMAN
		sex: 2,
		alignment: 0x11, // LAWFUL_GOOD
		abilities: { str: 14, dex: 10, con: 15, int: 11, wis: 18, chr: 13 },
		items: [
			{ ref: "BLUN04", slot: "WEAPON" }, // Mace
			{ ref: "CHAN01", slot: "ARMOUR" }, // Chain Mail
			{ ref: "SHLD03", slot: "SHIELD" }, // Medium Shield
			{ ref: "HELM01", slot: "HELM" }, // Helmet
			{ ref: "POTN08", slot: "ITEM" },
		],
		// Bless, Cure Light Wounds, Command, Protection From Evil · Aid, Hold Person,
		// Chant · Dispel Magic, Glyph of Warding · Cure Serious Wounds
		spells: [
			"SPPR101",
			"SPPR103",
			"SPPR102",
			"SPPR107",
			"SPPR201",
			"SPPR208",
			"SPPR203",
			"SPPR303",
			"SPPR304",
			"SPPR401",
		],
		proficiencies: [
			IE.IE_PROFICIENCYMACE,
			IE.IE_PROFICIENCYSWORDANDSHIELD,
			IE.IE_PROFICIENCYSLING,
			IE.IE_PROFICIENCYWARHAMMER,
			IE.IE_PROFICIENCYFLAIL,
			IE.IE_PROFICIENCYCLUB,
			IE.IE_PROFICIENCYQUARTERSTAFF,
		],
		script: "CLERIC1", // CLERIC AGGRESSIVE
	},
	{
		name: "Selune",
		portrait: "WOMAN2",
		classId: 1, // MAGE
		race: 2, // ELF
		sex: 2,
		alignment: 0x31, // CHAOTIC_GOOD
		abilities: { str: 9, dex: 17, con: 14, int: 18, wis: 12, chr: 11 },
		items: [
			{ ref: "STAF01", slot: "WEAPON" }, // Quarterstaff
			{ ref: "CLCK01", slot: "CLOAK" }, // Cloak of Protection +1
			{ ref: "WAND02", slot: "ITEM" }, // Wand of Fear
			{ ref: "POTN08", slot: "ITEM" },
		],
		// Magic Missile, Sleep, Shield, Grease · Melf's Acid Arrow, Mirror Image, Web ·
		// Fireball, Haste · Ice Storm
		spells: [
			"SPWI112",
			"SPWI116",
			"SPWI114",
			"SPWI101",
			"SPWI211",
			"SPWI212",
			"SPWI215",
			"SPWI304",
			"SPWI305",
			"SPWI404",
		],
		proficiencies: [
			IE.IE_PROFICIENCYQUARTERSTAFF,
			IE.IE_PROFICIENCYDAGGER,
			IE.IE_PROFICIENCYSLING,
			IE.IE_PROFICIENCYDART,
		],
		script: "MAGE1", // WIZARD AGGRESSIVE
	},
	{
		name: "Pip",
		portrait: "GENMHLF",
		classId: 4, // THIEF
		race: 5, // HALFLING
		sex: 1,
		alignment: 0x32, // CHAOTIC_NEUTRAL
		abilities: { str: 12, dex: 18, con: 15, int: 13, wis: 9, chr: 11 },
		items: [
			{ ref: "SW1H07", slot: "WEAPON" }, // Short Sword
			{ ref: "BOW05", slot: "WEAPON" }, // Shortbow
			{ ref: "AROW01", slot: "QUIVER", count: 40 }, // Arrows
			{ ref: "LEAT04", slot: "ARMOUR" }, // Studded Leather Armor
			{ ref: "POTN08", slot: "ITEM" },
		],
		spells: [],
		proficiencies: [
			IE.IE_PROFICIENCYSHORTSWORD,
			IE.IE_PROFICIENCYSHORTBOW,
			IE.IE_PROFICIENCYSINGLEWEAPON,
			IE.IE_PROFICIENCYDAGGER,
			IE.IE_PROFICIENCY2WEAPON,
			IE.IE_PROFICIENCYSLING,
			IE.IE_PROFICIENCYLONGSWORD,
		],
		skills: [
			IE.IE_LOCKPICKING,
			IE.IE_TRAPS,
			IE.IE_HIDEINSHADOWS,
			IE.IE_STEALTH,
			IE.IE_SETTRAPS,
			IE.IE_PICKPOCKET,
			IE.IE_DETECTILLUSIONS,
		],
		script: "THIEF3", // THIEF ADVENTURER
	},
	{
		name: "Fenwick",
		portrait: "MAN1",
		classId: 11, // DRUID
		race: 3, // HALF_ELF
		sex: 1,
		alignment: 0x22, // NEUTRAL
		abilities: { str: 13, dex: 14, con: 15, int: 12, wis: 17, chr: 16 },
		items: [
			{ ref: "STAF01", slot: "WEAPON" }, // Quarterstaff
			{ ref: "SLNG01", slot: "WEAPON" }, // Sling
			{ ref: "BULL01", slot: "QUIVER", count: 40 }, // Bullets
			{ ref: "LEAT01", slot: "ARMOUR" }, // Leather Armor
			{ ref: "POTN08", slot: "ITEM" },
		],
		// Cure Light Wounds, Shillelagh, Sanctuary · Barkskin, Slow Poison, Chant ·
		// Call Lightning, Dispel Magic · Cure Serious Wounds
		spells: [
			"SPPR103",
			"SPPR110",
			"SPPR109",
			"SPPR202",
			"SPPR212",
			"SPPR203",
			"SPPR302",
			"SPPR303",
			"SPPR401",
		],
		proficiencies: [
			IE.IE_PROFICIENCYQUARTERSTAFF,
			IE.IE_PROFICIENCYSLING,
			IE.IE_PROFICIENCY2HANDED,
			IE.IE_PROFICIENCYSCIMITAR,
			IE.IE_PROFICIENCYDAGGER,
			IE.IE_PROFICIENCYSPEAR,
			IE.IE_PROFICIENCYCLUB,
		],
		script: "CLERIC3", // DRUID OFFENSIVE/DEFENSIVE
	},
];

/** The `?chargen=0` provisional protagonist (CharGen.py:20 / CharGenEnd.py:112–140 shape). */
export const PROVISIONAL_FIGHTER = Object.freeze({
	classId: 2,
	level: 7,
	animId: 0x6000,
	name: "FIGHTER",
	abilities: { str: 18, strextra: 50, dex: 14, con: 16 },
});

/**
 * The variables the start menu leaves behind before it opens the load window: `oldgame` from the
 * campaign choice (bg2/Start.py:15–31) and `PlayMode` from LoadSingle (bg2/Start2.py:115–119).
 * `?save=` skips that menu. Without them Game.GameExpansion (bg2/Game.py:141–150) takes a Shadows
 * of Amn save for a Throne of Bhaal game and rewrites it for good: scripts, dialogues, dream
 * variables, and Yoshimo and Imoen removed (SAVEMODE-1).
 */
export function markSavedCampaign(svc, worldMap) {
	const tob = worldMap === "WORLDM25";
	svc.setVar("oldgame", tob ? 0 : 1);
	svc.setVar("PlayMode", tob ? 2 : 0);
}

/**
 * The recipe DevStart/DevSetup read from `svc.devEntry`.
 * @param {object} eng boot result
 * @param {{ saveSlot?: string|null, debugMode?: boolean, randomHero?: boolean, campaign?: string,
 *   startArea?: string|null, onSaveQueued?: (save: object) => void, rand?: () => number }} opts
 */
export function devEntryRecipe(eng, opts) {
	const { saveSlot = null, debugMode = false, randomHero = false, startArea = null } = opts;
	const { campaign = "" } = opts; // ?campaign=blackpits, or a name of CAMPAIGN.2DA, such as sod
	// GUILOAD.LoadGamePress (GUILOAD.py:135–150): DevStart queues the slot (SetupLoadGame),
	// starts the load screen and enters; HandleFlags loads it (boot-order slice 3).
	if (saveSlot) return { saveSlot, onSaveQueued: opts.onSaveQueued };
	if (randomHero)
		return {
			// The ported chargen laws with random picks; CharGenEnd raises EnterGame itself.
			setupParty: async (svc) => {
				if (campaign === "blackpits") svc.setVar("BlackPits", 1);
				else if (campaign) {
					if (!svc.enterCampaign(campaign)) return false;
					await svc.prepareCampaign();
				}
				return (await rollRandomHero(eng, { rand: opts.rand, campaignReady: true }))
					? "script"
					: false;
			},
		};
	return { setupParty: async () => buildHostParty(eng, { debugMode, startArea }) };
}

/** One DEBUG_PARTY member with its stock portrait. */
export function createDebugMember(eng, { portrait, ...spec }, level = 7) {
	const pc = eng.createPartyMember({ ...spec, level });
	pc.setPortrait(portrait);
	// GUICG13.py:16–38: the colours of the race and the class, which character creation starts from
	const colors = colorStatsFromPortrait(eng, pc, portrait);
	if (colors) saveStats(colors, pc);
	trainMember(eng, pc, spec, level);
	return pc;
}

/**
 * demo/SetupGame.py's CreatePlayer step for the host-built parties: the debug preview party
 * or the provisional fighter. DevSetup sets party AI and raises EnterGame afterwards.
 * @returns {"enter"|false}
 */
export function buildHostParty(eng, { debugMode = false, startArea = null } = {}) {
	if (!startArea) {
		mainLogger.event(
			LOG_LEVEL.ERROR,
			"DevEntry",
			{},
			"campaign start area is missing from START/STARTARE",
		);
		return false;
	}
	const party = debugMode
		? DEBUG_PARTY.map((member) => createDebugMember(eng, member))
		: [eng.createPartyMember({ ...PROVISIONAL_FIGHTER })];
	for (const pc of party) {
		eng.game.joinParty(pc);
		if (!debugMode) {
			eng.game.initActorPos(pc); // Game.cpp:396–434
			continue;
		}
		pc.AreaName = ""; // preview placement happens once the chosen area is loaded
		// FillPlayerInfo (GUIScript.cpp:6053–6395, UpdateAnimationID at :6343): the
		// race/gender/class animation once the member is in the party.
		const code = pc.updateAnimationID(false);
		if (code !== 0)
			mainLogger.event(
				LOG_LEVEL.WARNING,
				"DevEntry",
				{ code, pc: pc.getScriptName() },
				"debug party: UpdateAnimationID returned {} for {}",
				code,
				pc.getScriptName(),
			);
	}
	if (debugMode) {
		// The shipped campaign templates open at reputation 10.0; at 0 UpdateHappiness
		// (Actor.cpp:872) makes a good-aligned member quit as soon as it is recomputed.
		if (!eng.game.reputation) eng.game.reputation = 100;
		// A debug area jump skips the campaign start script. Match the journal's
		// chapter-zero display for the uninitialized chapter (GUIJRNL.py:80–82).
		if (eng.guiScript.getGameVar("chapter") === 0xffffffff) eng.game.locals.set("CHAPTER", 0);
		// Debug harness only (owner request): shops, identify, temples need money.
		eng.game.partyGold = DEBUG_PARTY_GOLD;
		mainLogger.event(
			LOG_LEVEL.MESSAGE,
			"DevEntry",
			{ gold: eng.game.partyGold },
			"debug party starts with {} gold",
			eng.game.partyGold,
		);
	}
	return "enter";
}
