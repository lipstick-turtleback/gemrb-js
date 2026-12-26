// SPDX-License-Identifier: GPL-2.0-or-later
// Effects and sounds of a fight read in idle time (docs/engine/mechanics/presentation/rendering.md § First blows).
import assert from "node:assert/strict";
import test from "node:test";
import { SClassID } from "@gemrb-js/engine";
import { createFightFiles, talkFiles } from "./fight-files.js";

const { IE_BAM_CLASS_ID: BAM, IE_VVC_CLASS_ID: VVC, IE_WAV_CLASS_ID: WAV } = SClassID;
const { IE_VEF_CLASS_ID: VEF, IE_2DA_CLASS_ID: TABLE, IE_SPL_CLASS_ID: SPL } = SClassID;
const { IE_DLG_CLASS_ID: DLG, IE_MOS_CLASS_ID: MOS } = SClassID;

/** An effect record: its picture at 8, its three sounds at 0x78, 0x80 and 0x90. */
function record(bam, ...sounds) {
	const bytes = new Uint8Array(0x1ec);
	const put = (text, at) => bytes.set(new TextEncoder().encode(text), at);
	put(bam, 8);
	for (const [i, at] of [0x78, 0x80, 0x90].entries()) put(sounds[i] ?? "", at);
	return bytes;
}

/** Everything a fighter's pieces lead to, each piece done once. */
function run(kind, actor, { files = {}, shots = {}, spells = {}, lists = {}, missing = [] } = {}) {
	const [read, freed] = [[], []];
	const gameData = {
		spellHits: [],
		castingGlows: ["", "GLOW"],
		exists: (name, type) => {
			if (type === VEF || type === TABLE) return lists[name]?.type === type;
			return type === VVC ? name in files : !missing.includes(name);
		},
		getVEFObject: (name) => lists[name],
		getFactoryResource: (name, type) => read.push([type, name]),
		readResRefTable: (table, into) => into.push(`${table}0`, `${table}1`),
		getSwingCount: (type) => (type === 7 ? 2 : -2),
		getItemSound: (type, _id, col) => ({ ok: true, sound: `SWI${type}${col}` }),
		getSpell: (name) => spells[name] ?? null,
		freeSpell: (_spell, name) => freed.push(name),
	};
	const source = createFightFiles({
		gameData,
		projectile: (index) => shots[index] ?? null,
		read: (name, type) => {
			read.push([type, name]);
			return files[name] ?? null;
		},
	});
	const pieces = source[kind](actor);
	const seen = new Set();
	while (pieces.length) {
		const [name, work] = pieces.shift();
		if (seen.has(name)) continue;
		seen.add(name);
		pieces.push(...(work() ?? []));
	}
	const names = (wanted) => read.filter(([type]) => type === wanted).map(([, name]) => name);
	return { pictures: names(BAM), records: names(VVC), sounds: names(WAV), freed };
}

const fighter = (more = {}) => ({
	Pos: { x: 1, y: 2 },
	services: {
		playSound: () => assert.fail("nothing may be heard"),
		scriptRuntime: {
			getActionName: (id) => ({ 1: "ForceSpellRES", 2: "ReallyForceSpell", 3: "SpellRES" })[id],
		},
	},
	Scripts: [null, {}],
	getArmorSound: () => assert.fail("this one rolls a die"),
	getArmorCode: () => "1",
	getBase: () => 0x6000,
	weaponInfo: [{ itemtype: 7, extHeader: { ProjectileAnimation: 3 } }, { itemtype: 0 }],
	getStat: () => 1,
	getCasterLevel: () => 9,
	getAnimationFile: () => null,
	getSoundTable: () => ({ tab: null }),
	playHitSound(_data, type) {
		this.services.playSound(`HIT${type}`);
	},
	spellbook: { spells: [] },
	...more,
});

test("a blow brings the swings of the weapon, the hits on the armor and what a shot shows", () => {
	const arrow = {
		BAMRes1: "ARROW",
		BAMRes2: "",
		FiringSound: "BOW",
		ArrivalSound: "*",
		travelData: { trailBAM: ["SMOKE", "", ""] },
		Extension: { Spread: "RING", VVCRes: "BOOM", Secondary: "", SoundRes: "BANG", AreaSound: "" },
	};
	const plate = { getArmorCode: () => "5" };
	const { pictures, records, sounds } = run("blows", fighter(plate), {
		shots: { 3: arrow },
		files: { BOOM: record("BOOMBAM", "BOOMON", "", "BOOMOFF") },
	});
	assert.deepEqual(pictures.sort(), ["ARROW", "BOOMBAM", "RING", "SMOKE"]);
	assert.deepEqual(records, ["BOOM"]);
	const clanks = sounds.filter((name) => name.startsWith("ARM_05"));
	assert.deepEqual([clanks.length, clanks[0], clanks.at(-1)], [9, "ARM_05", "ARM_05h"]);
	assert.deepEqual(sounds.filter((name) => !/^(HIT|ARM)/.test(name)).sort(), [
		"BANG",
		"BOOMOFF",
		"BOOMON",
		"BOW",
		"SWI72",
		"SWI73",
	]);
	assert.equal(sounds.filter((name) => name.startsWith("HIT")).length, 4);
});

test("cries come from the animation's own file, or else from the table, and only those of a fight", () => {
	const own = new Map([
		["attack", ["ROAR"]],
		["damage", ["OUCH"]],
		["selected", ["HELLO"]],
	]);
	const bare = { weaponInfo: [{ extHeader: null }], playHitSound() {} };
	const listed = run("blows", fighter({ ...bare, getAnimationFile: () => ({ sounds: own }) }));
	assert.deepEqual(listed.sounds, ["ROAR", "OUCH"]);
	const tab = {
		getColumnCount: () => 2,
		queryField: (row, i) => (i ? "*" : row === 8 ? "OW1 OW2" : row === 36 ? "HELLO" : "*"),
	};
	const table = run("blows", fighter({ ...bare, getSoundTable: () => ({ tab }) }));
	assert.deepEqual(table.sounds, ["OW1", "OW2"]);
});

test("a spell that is ready brings its casting, its shot and what its effects show, once", () => {
	const fx = (Opcode, more) => ({ Opcode, Resource: "", Parameter2: 0, ...more });
	const spell = {
		SpellType: 1,
		CastingGraphics: 1,
		CompletionSound: "DONE",
		ext_headers: [
			{ ProjectileAnimation: 1, features: [] },
			{
				ProjectileAnimation: 2,
				features: [
					fx(174, { Resource: "ZAP" }),
					fx(215, { Resource: "SPARK" }),
					fx(141, { Parameter2: 1 }),
					fx(12, { Resource: "NOTHING" }),
				],
			},
		],
		getHeaderIndexFromLevel: (level) => (level === 9 ? 1 : 0),
		addCastingGlow(queue, duration, _gender, services) {
			assert.ok(queue.getOwner().Pos);
			services.playDirectional(duration > 3 ? "CHA_M" : "CHA_S");
			queue.addEffect({});
		},
	};
	const memorized = (SpellResRef, Flags = 1) => ({ SpellResRef, Flags });
	const caster = fighter({
		spellbook: {
			spells: [
				[{ memorizedSpells: [memorized("spwi1"), memorized("SPWI1"), memorized("SPWI2", 0)] }],
				[{ memorizedSpells: [memorized("SPLOST")] }],
			],
		},
	});
	const { pictures, sounds, freed } = run("spells", caster, {
		spells: {
			SPWI1: spell,
			SPWI2: {
				get SpellType() {
					return assert.fail("already cast");
				},
			},
		},
		shots: { 1: { BAMRes1: "WEAK" }, 2: { BAMRes1: "STRONG" } },
		missing: ["CHA_S"],
	});
	assert.deepEqual(pictures.sort(), ["GLOW", "SPARK", "STRONG", "shtable1"]);
	assert.deepEqual(
		sounds.sort(),
		["CHA_M", "DONE", "ZAP"],
		"a sound the game lacks is not asked for",
	);
	assert.deepEqual(freed, ["SPWI1"], "the spell goes back to the engine's store");
});

const PLAIN = {
	SpellType: 1,
	CastingGraphics: 0,
	CompletionSound: "",
	getHeaderIndexFromLevel: () => 0,
	addCastingGlow() {},
};

test("spells that a script forces are foreseen too, by name or by number, and a script is searched once", () => {
	let searched = 0;
	const action = (actionID, resref0Parameter, int0Parameter = 0) => ({
		actionID,
		resref0Parameter,
		int0Parameter,
	});
	const script = {
		get responseBlocks() {
			searched++;
			const actions = [
				action(1, "dragrip"),
				action(2, "", 2304),
				action(3, "SPCHOSEN"),
				action(9, "SPOTHER"),
			];
			return [{ responseSet: { responses: [{ actions }] } }, { responseSet: null }];
		},
	};
	const spell = (BAMRes1) => ({
		...PLAIN,
		ext_headers: [{ ProjectileAnimation: BAMRes1, features: [] }],
	});
	const actor = fighter({ Scripts: [{ script }, null, { script }] });
	const { pictures } = run("spells", actor, {
		spells: { DRAGRIP: spell(1), SPWI304: spell(2), SPCHOSEN: spell(3), SPOTHER: spell(3) },
		shots: { 1: { BAMRes1: "GRIP" }, 2: { BAMRes1: "BALL" }, 3: { BAMRes1: "NO" } },
	});
	assert.deepEqual(pictures, ["GRIP", "BALL"]);
	assert.equal(searched, 3, "two looks whether it is a script, one search");
});

test("a picture made of several brings all of them, with their sounds", () => {
	const lists = {
		STORM: {
			type: VEF,
			entries: [{ resourceName: "RAIN" }, { resourceName: "THUNDER", sound: true }],
		},
		RAIN: { type: TABLE, entries: [{ resourceName: "DROP" }] },
		EMPTY: { type: VEF, entries: undefined },
	};
	const shots = { 3: { BAMRes1: "STORM", BAMRes2: "EMPTY" } };
	const { pictures, sounds } = run("blows", fighter({ playHitSound() {} }), { lists, shots });
	assert.deepEqual(pictures, ["DROP"]);
	assert.ok(sounds.includes("THUNDER"));
});

test("steps are named by the creature itself, each of them once, and its own clock does not move", () => {
	const Timers = { nextWalkSound: 77 };
	const walker = {
		Timers,
		anims: { getWalkSoundCount: () => 3 },
		playWalkSound() {
			assert.notEqual(this.Timers, Timers);
			this.Timers.nextWalkSound = 1000;
			this.services.playSound(`STEP${this.services.roll(1, 3, -1)}`);
		},
	};
	assert.deepEqual(run("steps", fighter(walker)).sounds, ["STEP0", "STEP1", "STEP2"]);
	const own = { ...walker, getAnimationFile: () => ({ steps: { sound: "S", count: 1 } }) };
	assert.deepEqual(run("steps", fighter(own)).sounds, ["STEP0"]);
	assert.deepEqual(run("steps", fighter({ ...walker, anims: null })).sounds, []);
	assert.equal(Timers.nextWalkSound, 77);
});

test("each piece names the file it reads", () => {
	const source = createFightFiles({ gameData: {}, projectile: () => null, read: () => null });
	const caster = fighter({
		spellbook: { spells: [[{ memorizedSpells: [{ SpellResRef: "SPWI304", Flags: 1 }] }]] },
	});
	assert.deepEqual(
		source.spells(caster).map(([name, , file]) => [name, file]),
		[["spell SPWI304", ["SPWI304", SPL]]],
	);
});

test("somebody to talk to brings the text and the window; without anybody nothing is read", () => {
	const read = [];
	const services = {
		backgrounds: ["MEDIUM", null, "LARGE"],
		window: () => ["BUTTON"],
		has: (name) => name !== "GONE",
		read: (name, type) => read.push([name, type]),
		loadBackground: (name) => read.push([name, "background"]),
		loadButton: (name) => read.push([name, "button"]),
	};
	const says = (...names) => names.map((name) => ({ getDialog: () => name }));
	const pieces = talkFiles({ ...services, people: says("DRAGON", "", "None", "GONE") });
	assert.deepEqual(
		pieces.map(([, , file]) => file),
		[["DRAGON", DLG], ["GONE", DLG], ["MEDIUM", MOS], ["LARGE", MOS], undefined],
	);
	const more = pieces.flatMap(([, work]) => work() ?? []);
	assert.deepEqual(
		more.map(([, , file]) => file),
		[["BUTTON", BAM]],
	);
	for (const [, work] of more) work();
	assert.deepEqual(read, [
		["DRAGON", DLG],
		["MEDIUM", "background"],
		["LARGE", "background"],
		["BUTTON", "button"],
	]);
	assert.deepEqual(talkFiles({ ...services, people: says("", "NONE") }), []);
});

test("robes, skin and the hides of monsters do not clank", () => {
	const quiet = [
		{ getArmorCode: () => "2", getBase: () => 0x6210 },
		{},
		{ getArmorCode: () => "\0" },
	];
	for (const more of quiet)
		assert.ok(!run("blows", fighter(more)).sounds.some((name) => name.startsWith("ARM")));
});
