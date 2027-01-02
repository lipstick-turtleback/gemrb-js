// SPDX-License-Identifier: GPL-2.0-or-later
// Debug saves (port addition — host tooling, no GemRB counterpart; owner request, 2026-12-23).
// Make a real save at any moment, or build one of the prepared moments of debug-save-recipes.js.
// The writer is the engine's own (SaveGameIterator.cpp:387–450) and a save made here is opened by
// the ordinary load path, so a test that starts from one also tests saving and loading.

import {
	BitOp,
	ControlStatus,
	GEM_OK,
	IE,
	IF,
	LOG_LEVEL,
	mainLogger,
	Point,
} from "@gemrb-js/engine";
import { EffectQueue } from "@gemrb-js/engine/core/EffectQueue.js";
import { applyEffect } from "@gemrb-js/engine/core/Interface.js";
import { SLOT } from "@gemrb-js/engine/core/Inventory.js";
import { IE_ANI } from "@gemrb-js/engine/core/Scriptable/Movable.js";
import { setSaveDir } from "@gemrb-js/engine/GUIScripts/GUICommon.js";
import { createEffect } from "@gemrb-js/formats/core/Effect.js";
import { BG1_RECIPES } from "./bg1-recipes.js";
import { HOUR, SAVE_RECIPES } from "./debug-save-recipes.js";
import { createDebugMember, DEBUG_PARTY, standApart } from "./dev-entry.js";
import { IWD2_RECIPES } from "./iwd2-recipes.js";
import { FIGHT_ID, randomFight } from "./random-fights.js";

const LIMITED = 0; // FX_DURATION_INSTANT_LIMITED: a duration in seconds, as spells give one
const EFFECT_SECONDS = 24 * 300; // one day of game time
const PROFICIENCIES = Array.from({ length: 27 }, (_, i) => IE.IE_PROFICIENCYBASTARDSWORD + i);
const THIEF_SKILLS = [
	IE.IE_LOCKPICKING,
	IE.IE_STEALTH,
	IE.IE_TRAPS,
	IE.IE_PICKPOCKET,
	IE.IE_HIDEINSHADOWS,
	IE.IE_DETECTILLUSIONS,
	IE.IE_SETTRAPS,
];
const scouts = {
	party: ["Pip", "Brogan", "Aelis", "Selune"],
	level: 6,
	gold: 415,
	member: {
		Pip: {
			portrait: "HAMT_",
			stats: { IE_TRAPS: 80, IE_PICKPOCKET: 75, IE_HIDEINSHADOWS: 95, IE_STEALTH: 95 },
		},
		Brogan: { portrait: "HMF_" },
		Aelis: { portrait: "DFF_" },
		Selune: { portrait: "HFW_" },
	},
};
export const IWDEE_RECIPES = Object.freeze([
	{
		...scouts,
		id: "iwdee-offering",
		about: "Scouting the trapped offering box in the Vale of Shadows",
		area: "AR3501",
		at: [391, 1550],
	},
	{
		...scouts,
		id: "iwdee-inn",
		about: "After dark at the Easthaven inn",
		area: "AR1008",
		at: [530, 282],
		hour: 22,
	},
	{
		...scouts,
		id: "iwdee-inn-entry",
		about: "Entering the Easthaven inn from the street (game entrance FR1000)",
		area: "AR1008",
		at: [383, 659],
		hour: 22,
	},

	{
		...scouts,
		id: "iwdee-kuldahar",
		about: "Kuldahar, under the great tree by day",
		area: "AR2100",
		level: 6,
	},
	{
		...scouts,
		id: "iwdee-pass",
		about: "Kuldahar Pass, the road out of Easthaven",
		area: "AR2000",
		level: 6,
	},
	{
		...scouts,
		id: "iwdee-vale",
		about: "The Vale of Shadows, its snow and its barrows",
		area: "AR3000",
		level: 6,
	},
	{
		...scouts,
		id: "iwdee-temple",
		about: "The Temple of the Forgotten God",
		area: "AR3600",
		level: 7,
	},
	{
		id: "iwdee-dragonseye",
		about: "The depths of Dragon's Eye: its doors, its traps and its troves",
		area: "AR9714",
		party: ["Brogan", "Aelis", "Selune", "Pip"],
		level: 7,
		quiet: true,
		member: {
			Brogan: { portrait: "HMF_" },
			Aelis: { portrait: "DFF_" },
			Selune: { portrait: "HFW_" },
			Pip: { portrait: "HAMT_" },
		},
	},
	{
		id: "iwdee-severed-hand",
		about: "The Severed Hand: a crowded dungeon of doors and troves",
		area: "AR4005",
		party: ["Brogan", "Aelis", "Selune", "Pip"],
		level: 8,
		quiet: true,
		member: {
			Brogan: { portrait: "HMF_" },
			Aelis: { portrait: "DFF_" },
			Selune: { portrait: "HFW_" },
			Pip: { portrait: "HAMT_" },
		},
	},
	{
		...scouts,
		id: "iwdee-dorns-deep",
		about: "Dorn's Deep, the dwarven halls under the mountain",
		area: "AR6000",
		level: 9,
	},
	{
		...scouts,
		id: "iwdee-wyrm",
		about: "Wyrm's Tooth, the glacier above Dorn's Deep",
		area: "AR7000",
		level: 10,
	},
	{
		id: "iwdee-easthaven-night",
		about: "Easthaven after dark: the same tiles, the night light",
		area: "AR1000",
		quiet: true,
		level: 5,
		hour: 23,
		party: ["Brogan", "Aelis", "Selune"],
		member: {
			Brogan: { portrait: "HMF_" },
			Aelis: { portrait: "DFF_" },
			Selune: { portrait: "HFW_" },
		},
	},
	{
		...scouts,
		id: "iwdee-foes",
		about: "Skeletons and a zombie risen in Easthaven, for a spell to be aimed at",
		area: "AR1000",
		quiet: true,
		enemies: [
			{ ref: "SKELWAR", at: [240, -60] },
			{ ref: "SKELARH1", at: [280, 40] },
			{ ref: "ZOMBIE", at: [330, -10] },
		],
	},

	// The far ends of the campaign and its two expansions, each with art of its own.
	...[
		["iwdee-frozen-easthaven", "Easthaven under the ice of the last chapter", "AR1100", 11],
		["iwdee-crystal-tower", "The crystal tower over Easthaven", "AR1102", 11],
		["iwdee-hand-garden", "A tower of the Severed Hand", "AR5303", 8],
		["iwdee-ice-palace", "The ice halls of Wyrm's Tooth", "AR7004", 10],
		["iwdee-lava", "Lower Dorn's Deep and its rivers of fire", "AR8011", 11],
		["iwdee-lonelywood", "Lonelywood, where Heart of Winter begins", "AR9100", 11],
		["iwdee-barbarians", "The camp of the barbarians", "AR9200", 11],
		["iwdee-burial-isle", "The Burial Isle", "AR9300", 11],
		["iwdee-glacier", "The caves inside the glacier", "AR9501", 12],
		["iwdee-castle", "The castle of Trials of the Luremaster", "AR9700", 12, [931, 1384]],
		["iwdee-jungle-caves", "The green caves under the castle", "AR9800", 12],
	].map(([id, about, area, level, at]) => ({
		...scouts,
		id,
		about,
		area,
		level,
		...(at && { at }),
	})),
	// Every kind of creature that only IWD:EE has, side by side (IWDCREATURE-1)
	...[
		[
			"iwdee-people",
			"The barbarians, Arundel, the seer, gnomes, suits of armour and other people of the north",
			["BAR1AXE", "BAR2AXE", "BAR3AXE", "HJOLLDER", "JORN", "SKALDAR", "WYLFDENE", "ARUNDEL"],
			["SEER", "POQUELIN", "CALLARD", "SVIRFNEB", "PSENTRY", "SENTRY", "CYANIMP3", "GOBLINE"],
			["WIGHTBA", "DROWNED", "SHADOW", "SUMSHAD", "HRPCAT", "SACLER", "SAGRDM", "SUMDOOM"],
		],
		[
			"iwdee-monsters",
			"Belhifet, giants, elementals, yetis, a remorhaz and other monsters of the north",
			["BELHIF", "GIANTFRO", "GIANTFIR", "VERBEEG", "GOLEMIRO"],
			["ELEMEART", "ELEMFIRE", "ELEMWAT", "VSCYETI", "DLSCRAG"],
			["REMORHA", "TANARRI", "SAUMBER", "FROSTBIT", "DEMNABSU"],
		],
	].map(([id, about, ...rows]) => ({
		...scouts,
		id,
		about,
		area: "AR1000",
		level: 15,
		quiet: true,
		enemies: rows.flatMap((row, y) =>
			row.map((ref, x) => ({
				ref,
				at: [Math.round((x - (row.length - 1) / 2) * (1040 / row.length)), y * 150 - 170],
			})),
		),
	})),
	{
		...scouts,
		id: "iwdee-high-magic",
		about: "Trolls at hand for the spells of a great mage and a great priest",
		area: "AR1000",
		level: 15,
		quiet: true,
		enemies: [
			{ ref: "TROLLICE", at: [240, -60] },
			{ ref: "TROLLICE", at: [290, 40] },
			{ ref: "NEOOROG", at: [330, -10] },
		],
	},
	{
		id: "iwdee-conlan",
		about: "Kuldahar, trading equipment with Conlan at the smithy",
		area: "AR2103",
		party: ["Brogan", "Aelis", "Selune", "Pip"],
		level: 4,
		gold: 738,
		member: {
			Brogan: {
				portrait: "HMF_",
				items: [
					["AX1H01", 0],
					["SW1H07", 0],
					["BOW05", 0],
					["AROW01", 18],
					["POTN08", 2],
					["SW1H02", 0],
				],
			},
			Aelis: { portrait: "DFF_" },
			Selune: { portrait: "HFW_" },
			Pip: { portrait: "HAMT_" },
		},
	},

	{
		...scouts,
		id: "iwdee-level-up",
		about: "Every member has the experience for a higher level",
		area: "AR1000",
		// Pip keeps the thief's skills of `scouts`, so the level-up pages have points to spend.
		member: Object.fromEntries(
			scouts.party.map((name) => [name, { ...scouts.member[name], xp: 400000 }]),
		),
	},

	{
		id: "iwdee-easthaven",
		about: "A party in Easthaven",
		area: "AR1000",
		quiet: true,
		level: 5,
		party: ["Brogan", "Aelis", "Selune"],
		member: {
			Brogan: { portrait: "HMF_" },
			Aelis: { portrait: "DFF_" },
			Selune: { portrait: "HFW_" },
		},
	},
]);

const RECIPES = [...SAVE_RECIPES, ...BG1_RECIPES, ...IWDEE_RECIPES, ...IWD2_RECIPES];
const AF_NOSAVE = 1; // Map.h:56
const TICKS_PER_DAY = 24 * HOUR;

/** Log the reason and stop (rule 12): a save that misses its point must not be written. */
function refuse(id, reason) {
	mainLogger.event(LOG_LEVEL.ERROR, "DebugSave", { id }, "debug save {}: {}", id, reason);
	throw new Error(`debug save ${id}: ${reason}`);
}

export function findRecipe(id) {
	const wanted = String(id).toLowerCase();
	const fight = FIGHT_ID.exec(wanted);
	if (fight) return randomFight(Number(fight[1]));
	const recipe = RECIPES.find((candidate) => candidate.id === wanted);
	return (
		recipe ??
		refuse(id, `unknown; choose one of ${RECIPES.map((r) => r.id).join(", ")}, fight-<number>`)
	);
}

/** The world map that a recipe's campaign starts from. */
export function recipeWorldMap(recipe) {
	return { tob: "WORLDM25", sod: "BGMAP" }[recipe.campaign] ?? "WORLDMAP";
}

function createMember(eng, recipe, who) {
	const { game } = eng;
	if (typeof who === "object") return createDebugMember(eng, who, recipe.level);
	if (who.startsWith("ready:")) {
		// SPParty.py:116–124: a hero of a party that the game has ready, who takes a place of the party at once
		const slot = game.pcs.length + 1;
		if (eng.guiScriptSvc().createPlayer(who.slice(6), slot, 1) < 0)
			refuse(recipe.id, `the game has no ready hero ${who.slice(6)}`);
		return game.findPC(slot) ?? refuse(recipe.id, `${who.slice(6)} did not join`);
	}
	if (who.startsWith("npc:")) {
		const name = who.slice(4).toLowerCase();
		const npc = game.npcs.find((actor) => actor.getScriptName().toLowerCase() === name);
		return npc ?? refuse(recipe.id, `the campaign has no companion ${who.slice(4)}`);
	}
	const spec = DEBUG_PARTY.find((member) => member.name === who);
	if (!spec) refuse(recipe.id, `unknown party member ${who}`);
	return createDebugMember(eng, spec, recipe.level);
}

/**
 * A real death, not only its flag: Raise Dead asks for GENERAL = DEAD (splprot.2da row 103), which
 * Actor::Die sets, and the belongings lie on the ground. The game clock stands still here, so
 * the steps that follow one another over a few ticks are taken in turn.
 */
function kill(id, pc) {
	pc.setBase(IE.IE_HITPOINTS, 0);
	pc.die(null);
	pc.checkOnDeath(); // drops the belongings
	pc.InternalFlags &= ~IF.JUSTDIED;
	pc.setStance(IE_ANI.TWITCH); // the falling animation is over
	pc.checkOnDeath(); // and now the actor is dead
	if (!(pc.getBase(IE.IE_STATE_ID) & IE.STATE_DEAD)) refuse(id, `${pc.getName()} did not die`);
}

function applyMember(id, pc, change) {
	if (change.portrait) pc.setPortrait(change.portrait);
	if (change.xp !== undefined) pc.setBase(IE.IE_XP, change.xp);
	for (const [stat, value] of Object.entries(change.stats ?? {})) {
		if (IE[stat] === undefined) refuse(id, `unknown stat ${stat}`);
		pc.setBase(IE[stat], value);
	}
	for (const [ref, count] of change.items ?? []) {
		// the backpack: a slot of any type would put a halberd on the feet
		const slot = pc.inventory.findCandidateSlot(SLOT.INVENTORY, 0);
		if (slot === -1) refuse(id, `${pc.getName()} has no room for ${ref}`);
		pc.inventory.addSlotItemRes(ref, slot, count, 0, 0);
		if (!pc.inventory.Slots.some((item) => item?.ItemResRef === ref)) refuse(id, `no item ${ref}`);
	}
	for (const [opcode, param1, param2] of change.effects ?? []) {
		const fx = createEffect(opcode, param1, param2, LIMITED);
		fx.Duration = EFFECT_SECONDS;
		// Interface::ApplyEffect (Interface.cpp:3679): the actor's own queue would not start the clock
		const createQueue = () => new EffectQueue(pc.fxqueue.services);
		applyEffect(fx, pc, pc, { createQueue });
		if (!pc.fxqueue.effects.some((live) => live.Opcode === opcode))
			refuse(id, `effect ${opcode} did not take on ${pc.getName()}`);
	}
	if (change.effects) pc.refreshEffectsNow();
	if (change.hp !== undefined) pc.setBase(IE.IE_HITPOINTS, change.hp);
	if (change.dead) kill(id, pc);
}

/** Put the engine into a recipe's moment. Replaces the running game. */
export async function buildMoment(eng, recipe) {
	const { id } = recipe;
	const svc = eng.guiScriptSvc();
	svc.setVar("oldgame", recipe.campaign === "tob" ? 0 : 1);
	svc.setVar("BlackPits", recipe.campaign === "blackpits" ? 1 : 0);
	const other = recipe.campaign === "sod" ? "SOD" : ""; // one of CAMPAIGN.2DA, or the game's own
	if (!svc.enterCampaign(other) && other) refuse(id, "the expansion is not installed");
	const { template = "BALDUR", saveVersion } = recipe;
	await eng.loadCampaignTemplate(template, recipeWorldMap(recipe), "", saveVersion);
	const { game } = eng;
	// Below 3 GameExpansion resets the reputation (bg2/Game.py:134–135); it still raises 3 to
	// the campaign's own number when the save is entered.
	game.expansion = 3;
	game.gameTime = (recipe.day ?? 0) * TICKS_PER_DAY + (recipe.hour ?? 10) * HOUR;
	await eng.cache.prefetchArea?.(recipe.area);
	const map = game.getMap(recipe.area, true);
	if (!map) refuse(id, `no area ${recipe.area}`);
	if (recipe.enemies) {
		// The small maps are made for ambushes: marked as never saved, with a script that sends
		// bandits or slavers in. Here they are only the ground.
		map.AreaFlags &= ~AF_NOSAVE;
	}
	if (recipe.enemies || recipe.quiet) map.setScript("", 0);
	const at = recipe.at ?? [map.entrances[0]?.pos.x, map.entrances[0]?.pos.y];
	if (!Number.isFinite(at[0]))
		refuse(id, `${recipe.area} has no entrance; give the recipe a place`);

	game.currentArea = recipe.area; // JoinParty refuses a companion of another area
	recipe.party.forEach((who, index) => {
		const pc = createMember(eng, recipe, who);
		const companion = typeof who === "string" && who.startsWith("npc:");
		if (!companion) {
			if (!game.pcs.includes(pc)) game.joinParty(pc, 1 | 2); // JP_JOIN | JP_SELECT (Game.h)
			game.selectActor(pc, true, 0);
			pc.updateAnimationID(false);
		}
		// A new member's own gold moves to the party's purse on its first refresh in an area
		// (Actor.cpp:1279–1289), which would change the recipe's amount after the save.
		pc.setBase(IE.IE_GOLD, 0);
		map.addActor(pc, true);
		standApart(pc, { x: at[0], y: at[1] }, index);
		if (companion) {
			// The action their own dialogue runs (Actions.cpp:3100–3143): it also replaces the
			// scripts and the dialogue of the place where the campaign first shows them.
			svc.executeString("JoinParty()", pc.getGlobalID());
			pc.processActions(); // the string is only queued
			if (!game.pcs.includes(pc)) refuse(id, `${pc.getName()} did not join`);
			game.selectActor(pc, true, 0);
		}
	});
	for (const [name, change] of Object.entries(recipe.member ?? {})) {
		const pc = game.pcs.find((member) => member.getName() === name);
		if (!pc) refuse(id, `${name} is not in the party`);
		applyMember(id, pc, change);
	}

	for (const {
		ref,
		at: [dx, dy],
	} of recipe.enemies ?? [])
		if (!map.spawnCreature(new Point(at[0] + dx, at[1] + dy), ref))
			refuse(id, `no creature ${ref}`);

	// As demo/SetupGame.py:18 does for a prepared party: without it nobody hits back (SIEGESAVE-1).
	game.setControlStatus(ControlStatus.PARTY_AI, BitOp.OR);
	game.partyGold = recipe.gold ?? 1000;
	game.reputation = recipe.reputation ?? 100;
	if (recipe.formation !== undefined) game.whichFormation = recipe.formation;
	for (const [name, value] of Object.entries(recipe.globals ?? {})) game.locals.set(name, value);
	for (const [name, value] of Object.entries(recipe.areaVars ?? {})) map.locals.set(name, value);
	for (const [strRef, section] of recipe.journal ?? []) game.addJournalEntry(strRef, section, 0);
	return map;
}

/**
 * Save the running game now. `force` skips the engine's CanSave refusals (combat, dialogue,
 * cutscenes), because a debug save is wanted most at those moments.
 * @returns {string} the slot's name
 */
export function captureSave(eng, name, { force = true } = {}) {
	setSaveDir(eng.guiScriptSvc()); // GUISAVE.py:86: Icewind Dale II keeps its saves in `mpsave`
	// The same name replaces its slot, so rebuilding a moment does not fill the load window.
	const slot = findDebugSave(eng, name);
	const result = eng.saveGame(name, slot, null, { force, displaySuccess: false });
	if (result !== GEM_OK) refuse(name, `the engine refused to save (${result})`);
	return name;
}

/**
 * Build a prepared moment and save it under its own id.
 * @param {{ commitNow: (write: () => number) => Promise<number> }} saves the browser's save storage
 */
export async function buildDebugSave(eng, saves, id) {
	const recipe = findRecipe(id);
	await buildMoment(eng, recipe);
	return commitSave(eng, saves, recipe.id);
}

/** Save now and wait until the browser's storage has it. */
export async function commitSave(eng, saves, name) {
	await saves.commitNow(() => {
		captureSave(eng, name);
		return GEM_OK;
	});
	return findDebugSave(eng, name) ?? refuse(name, "the new save is not listed");
}

/** The slot of a save made here, as the engine's iterator finds it. */
export function findDebugSave(eng, name) {
	return eng.getSaveGames().find((save) => save.getName() === name) ?? null;
}

/** What a player would notice missing. Two equal snapshots mean the game came back whole. */
export function snapshotGame(eng, recipe = null) {
	const { game } = eng;
	const map = game.getMap(game.currentArea, true);
	return {
		area: game.currentArea,
		time: game.gameTime,
		gold: game.partyGold,
		reputation: game.reputation,
		formation: game.whichFormation,
		journal: game.getJournalCount(),
		globals: Object.keys(recipe?.globals ?? {}).map((name) => [name, game.locals.get(name)]),
		areaVars: Object.keys(recipe?.areaVars ?? {}).map((name) => [name, map?.locals.get(name)]),
		party: game.pcs.map((pc) => ({
			name: pc.getName(),
			slot: pc.InParty,
			area: pc.AreaName,
			at: [pc.Pos.x, pc.Pos.y],
			class: pc.getBase(IE.IE_CLASS),
			trained: [...PROFICIENCIES, ...THIEF_SKILLS].map((stat) => pc.getStat(stat)),
			levels: [IE.IE_LEVEL, IE.IE_LEVEL2, IE.IE_LEVEL3].map((stat) => pc.getBase(stat)),
			xp: pc.getBase(IE.IE_XP),
			hp: pc.getBase(IE.IE_HITPOINTS),
			state: pc.getStat(IE.IE_STATE_ID),
			effects: pc.fxqueue.getSavedEffectsCount(),
			items: pc.inventory.Slots.flatMap((item, slot) =>
				item ? [`${slot}:${item.ItemResRef}:${item.Usages[0]}`] : [],
			),
			spells: [0, 1, 2].flatMap((type) =>
				Array.from({ length: 9 }, (_, level) => pc.spellbook.getKnownSpellsCount(type, level)),
			),
		})),
	};
}
