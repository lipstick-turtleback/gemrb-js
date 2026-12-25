// SPDX-License-Identifier: GPL-2.0-or-later
// Effects and sounds of a fight read in idle time (docs/engine/mechanics/presentation/rendering.md § First blows).
import assert from "node:assert/strict";
import test from "node:test";
import { SClassID } from "@grb/engine";
import { createFightFiles } from "./fight-files.js";

const { IE_BAM_CLASS_ID: BAM, IE_VVC_CLASS_ID: VVC, IE_WAV_CLASS_ID: WAV } = SClassID;

/** An effect record: its picture at 8, its three sounds at 0x78, 0x80 and 0x90. */
function record(bam, ...sounds) {
	const bytes = new Uint8Array(0x1ec);
	const put = (text, at) => bytes.set(new TextEncoder().encode(text), at);
	put(bam, 8);
	for (const [i, at] of [0x78, 0x80, 0x90].entries()) put(sounds[i] ?? "", at);
	return bytes;
}

/** Everything a fighter's pieces lead to, each piece done once. */
function run(kind, actor, { files = {}, shots = {}, spells = {}, missing = [] } = {}) {
	const [read, freed] = [[], []];
	const gameData = {
		spellHits: [],
		castingGlows: ["", "GLOW"],
		exists: (name, type) => (type === VVC ? name in files : !missing.includes(name)),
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
	services: { playSound: () => assert.fail("nothing may be heard") },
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
	const { pictures, records, sounds } = run("blows", fighter(), {
		shots: { 3: arrow },
		files: { BOOM: record("BOOMBAM", "BOOMON", "", "BOOMOFF") },
	});
	assert.deepEqual(pictures.sort(), ["ARROW", "BOOMBAM", "RING", "SMOKE"]);
	assert.deepEqual(records, ["BOOM"]);
	assert.deepEqual(sounds.filter((name) => !name.startsWith("HIT")).sort(), [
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
	assert.deepEqual(sounds.sort(), ["CHA_M", "ZAP"], "a sound the game lacks is not asked for");
	assert.deepEqual(freed, ["SPWI1"], "the spell goes back to the engine's store");
});
