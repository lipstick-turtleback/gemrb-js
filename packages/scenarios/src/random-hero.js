// SPDX-License-Identifier: GPL-2.0-or-later
// Dev/testing tool (no GemRB counterpart): skip the character-creation windows and
// build a random protagonist through the same ported laws the windows call —
// Start2.NewSingle's variables, GemRB.CreatePlayer("charbase"), the GUICG2 class
// filter and SetClass, the GUICG22 kit tables, GUICG3's ALIGNMNT gate, the GUICG4
// roll law, CharGen6's slot/skill reset, GUICG15's racial enemy — then hands the
// actor to the real CharGenEnd, whose GemRB.EnterGame raises QF_ENTERGAME.
// Not covered yet: wizard spell picks (GUICG7), thief skill points (GUICG6) and
// proficiency points (GUICG9) stay at their reset values.

import {
	charGenRollAbilities,
	charGenSetClass,
	GTV,
	getClassRowName,
	getKitRowName,
	getRaceRowName,
	IE,
	loadCommonTables,
	mainLogger,
	resetCharGenSkillPicks,
	setCreatureStat,
	tableGetValue,
} from "@gemrb-js/engine";

const NAMES = [
	"Abdel",
	"Aldric",
	"Brynn",
	"Corwin",
	"Dara",
	"Eldoth",
	"Faren",
	"Ilyra",
	"Kivan",
	"Mira",
];

/**
 * Build a random hero and arm CharGenEnd (which raises EnterGame itself). The caller's
 * game loop runs it: the DevSetup dev entry (mechanics/runtime/boot-order.md §3) or createRandomHero.
 * @param {object} eng boot result
 * @param {{ rand?: () => number, campaignReady?: boolean }} [options] rand: a [0,1) source
 *   (tests seed it); campaignReady: LoadGame(None) already ran (DevStart did it)
 * @returns {Promise<{ pc: object, choices: object }|null>}
 */
export async function rollRandomHero(eng, { rand = Math.random, campaignReady = false } = {}) {
	const pick = (list) => list[Math.floor(rand() * list.length)];
	const svc = eng.guiScriptSvc();
	const gameData = eng.gameData;
	const load = (name) => gameData.loadTable(name, true);
	const fail = (why) => {
		mainLogger.error("RandomHero", why);
		return null;
	};

	// Start2.NewSingle (Start2.py:124–131): LoadGame(None), PlayMode, Slot.
	if (svc.getVar("oldgame") === null) svc.setVar("oldgame", 1); // SoA, as Start.py
	if (!campaignReady) await svc.prepareCampaign?.();
	svc.setVar("PlayMode", svc.getVar("oldgame") === 0 ? 2 : 0);
	svc.setVar("Slot", 1);
	svc.setVar("ImportedChar", 0);
	const tables = loadCommonTables(gameData);

	// CharGen.py:20 — the charbase actor in party slot 1.
	if (svc.createPlayer("charbase", 1 | 0x8000, 0, 11) < 0)
		return fail("CreatePlayer(charbase) failed");
	const pc = eng.game.findPC(1);
	if (!pc) return fail("charbase did not join slot 1");
	const set = (stat, value) => setCreatureStat(pc, stat, value, true, svc.hasFeature);

	// Gender (GUICG1).
	const gender = pick([1, 2]);
	set(IE.IE_SEX, gender);

	// Race (GUICG8) and class (GUICG2 / GUICG10): any clsrcreq-allowed row, single
	// or multiclass. Races whose racetext row name has no clsrcreq column get no
	// class from GUICG2 (upstream too: EE names the half-orc column HALFORC, the
	// racetext row HALF_ORC), so only races with an allowed class are drawn.
	const clsrcreq = load("clsrcreq");
	if (!clsrcreq) return fail("clsrcreq is missing");
	const allowedClasses = (raceRow) => {
		const list = [];
		for (let i = 1; i <= tables.Classes.getRowCount(); i++) {
			const allowed = clsrcreq.queryFieldSigned(tables.Classes.getRowName(i - 1), raceRow);
			if (allowed !== 0) list.push([i, allowed]);
		}
		return list;
	};
	const races = [];
	for (let row = 0; row < tables.Races.getRowCount(); row++) {
		if (allowedClasses(tables.Races.getRowName(row)).length) races.push(row);
	}
	if (!races.length) return fail("no race has an allowed class in clsrcreq");
	set(IE.IE_RACE, tables.Races.queryFieldSigned(pick(races), "ID"));
	const raceName = getRaceRowName(pc, -1, tables);
	const classes = allowedClasses(raceName);
	if (!classes.length) return fail(`no class allowed for ${raceName}`);
	const [classIndex, allowed] = pick(classes);
	svc.setVar("Class", classIndex);
	svc.setVar("Class Kit", 0);
	svc.setVar("MAGESCHOOL", allowed === 2 ? 5 : 0); // GUICG2.py:82–83 illusionist gnomes
	charGenSetClass(pc, svc);
	const className = getClassRowName(classIndex - 1, "index", tables);
	const multi = tables.Classes.queryFieldSigned(className, "MULTI") !== 0;

	// Kit (GUICG22): single classes pick a kittable row; mages pick a school.
	if (!multi) {
		const kitTableName = tableGetValue(load("kittable"), className, raceName);
		const kitTable = kitTableName && kitTableName !== "*" ? load(String(kitTableName)) : null;
		if (kitTable) {
			const rows = [];
			for (let i = 0; i < kitTable.getRowCount(); i++) {
				const kit = tableGetValue(kitTable, i, 0);
				if (kit !== "*") rows.push([i, kit]);
			}
			const [row, kit] = pick(rows) ?? [0, 0];
			const kitIndex = className === "MAGE" ? (row === 0 ? 0 : row + 21) : Number(kit) || 0;
			if (className === "MAGE" && kitIndex) svc.setVar("MAGESCHOOL", kitIndex - 21);
			if (kitIndex) {
				// GUICG22.py:215–239 NextPress
				const kitRow = tables.KitList.getRowName(kitIndex);
				const kitValue = tableGetValue(tables.KitList, kitRow, eng.isEE ? "KITIDS" : "UNUSABLE");
				set(IE.IE_KIT, Number(kitValue) >>> 0);
			}
		}
	}

	// Alignment (GUICG3): the ALIGNMNT columns this class/kit permits.
	const alignmnt = load("ALIGNMNT");
	const kitName = getKitRowName(pc, true, -1, tables);
	const aligns = [];
	for (let i = 0; i < tables.Aligns.getRowCount(); i++) {
		if (alignmnt?.queryFieldSigned(kitName, tables.Aligns.queryField(i, 4)) !== 0) aligns.push(i);
	}
	const alignRow = pick(aligns.length ? aligns : [0]);
	set(IE.IE_ALIGNMENT, tables.Aligns.queryFieldSigned(alignRow, 3));

	// Abilities (GUICG4 RollPress law), stored as GUICG4.NextPress does.
	const rolled = charGenRollAbilities(gameData, {
		raceName,
		className: getClassRowName(pc, -1, tables),
		kitName,
		roll: (dice, size, add) => {
			let total = add;
			for (let d = 0; d < dice; d++) total += 1 + Math.floor(rand() * size);
			return total;
		},
	});
	const order = ["str", "dex", "con", "int", "wis", "chr"];
	for (let i = 0; i < 6; i++)
		set(tables.Ability.queryFieldSigned(i, 3), rolled.abilities[order[i]]);
	set(IE.IE_STREXTRA, rolled.strextra);

	// CharGen6: reset skills/profs/spells and build the spell slots — the engine's own
	// picks law, without the GUICG overview the GUI flow would open next (CharGen6.py:97).
	resetCharGenSkillPicks(pc, svc);

	// Racial enemy (GUICG15) for classes with a HATERACE table.
	const hateTableName = tables.ClassSkills.queryField(getClassRowName(pc, -1, tables), "HATERACE");
	const hateTable = hateTableName && hateTableName !== "*" ? load(hateTableName) : null;
	if (hateTable?.getRowCount()) {
		set(
			IE.IE_HATEDRACE,
			hateTable.queryFieldSigned(Math.floor(rand() * hateTable.getRowCount()), 1),
		);
	}

	// Appearance (GUIPortraitCommon) and name (GUICG5) as the tokens CharGenEnd reads.
	const pictures = load("PICTURES");
	const portraits = [];
	for (let i = 0; i < (pictures?.getRowCount() ?? 0); i++) {
		if (pictures.queryFieldSigned(i, 0) === gender) portraits.push(pictures.getRowName(i));
	}
	if (portraits.length) {
		const portrait = pick(portraits);
		svc.setToken("LargePortrait", `${portrait}M`);
		svc.setToken("SmallPortrait", `${portrait}S`);
	}
	const name = pick(NAMES);
	svc.setToken("CHARNAME", name);

	// CharGenEnd → GemRB.EnterGame → HandleFlags QF_ENTERGAME → the host's enterGame.
	svc.setNextScript("CharGenEnd");
	const choices = {
		name,
		gender,
		race: raceName,
		class: className,
		kit: kitName,
		alignment: tables.Aligns.getRowName(alignRow),
		abilities: rolled.abilities,
	};
	mainLogger.message("RandomHero", "Random hero: {}", JSON.stringify(choices));
	return { pc, choices };
}

/**
 * Create and enter the game with a random hero, pumping the pre-game loop until
 * CharGenEnd's EnterGame reaches the host seam (tests; at most 8 frames).
 * @param {object} eng boot result
 * @param {{ rand?: () => number }} [options]
 * @returns {Promise<{ pc: object, choices: object }|null>}
 */
export async function createRandomHero(eng, options = {}) {
	const rolled = await rollRandomHero(eng, options);
	if (!rolled) return null;
	let entry = null;
	const prior = eng.guiHooks.enterGame;
	eng.guiHooks.enterGame = (hero, saved) => {
		entry = { pc: hero, saved };
	};
	try {
		for (let frame = 0; frame < 8 && !entry; frame++) eng.updatePregameLoop();
	} finally {
		eng.guiHooks.enterGame = prior;
	}
	if (!entry?.pc) {
		mainLogger.error("RandomHero", "CharGenEnd did not enter the game");
		return null;
	}
	return { pc: entry.pc, choices: rolled.choices };
}
