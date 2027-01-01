// SPDX-License-Identifier: GPL-2.0-or-later
// IWDCREATURE-1: IWD:EE took its creatures from the table of BG2:EE, which ends before its own begin. The barbarians, the
// giants, Arundel and Belhifet were all drawn as a rhinoceros beetle. Each Enhanced Edition describes every creature in an INI
// file, so the audit below asks the installed games themselves.
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import test from "node:test";
import { gameFolder } from "@gemrb-js/test-kit/game-folder";
import { avatarTablesFromUnhardcoded, findAvatarRow } from "../src/core/Avatars.js";
import { UNHARDCODED_BY_TYPE } from "../src/data/installations.js";

const bodies = (game) => {
	const rows = avatarTablesFromUnhardcoded({}, UNHARDCODED_BY_TYPE[game]);
	return (id) => findAvatarRow(rows, id);
};

test("IWDCREATURE-1: the creatures of IWD:EE have bodies of their own", () => {
	const body = bodies("iwdee");
	for (const [id, art, type] of [
		[0xe230, "MBRH", 9],
		[0xe243, "MARU", 9],
		[0xe244, "MBA1", 9],
		[0xe253, "MREM", 16],
		[0xe256, "MBE1", 9],
		[0xe300, "MGHO", 9],
		[0x1101, "MWDR", 11],
	]) {
		const row = body(id);
		assert.deepEqual([row.animId, row.prefixes[0], row.animType], [id, art, type]);
	}
	assert.equal(body(0x1103).paletteType, "GR", "the green fiend");
	assert.equal(body(0xe24a).stanceOverride[5], 16, "Icasaracht's guise has no art for its fall");
	assert.equal(bodies("bg2ee")(0xe243).prefixes[0], "MBRH", "BG2:EE has no such creature");
});

test("CREATUREART-1: women among the gnomes, a harlot and a rat", () => {
	for (const game of ["bgee", "bg2ee", "iwdee"]) {
		const body = bodies(game);
		assert.equal(body(0x6214).prefixes[0], "CDFW1");
		assert.equal(body(0x7d04).prefixes[0], "NPRO");
		assert.equal(body(0xcc04).prefixes[0], "ARAT");
	}
});

const CRE = 0x3f1;
const INI = 0x802;

/** Names of the game's own files of one kind, from chitin.key. */
function namesOf(root, kind) {
	const key = readFileSync(join(root, "chitin.key"));
	const count = key.readUInt32LE(12);
	const start = key.readUInt32LE(20);
	const names = [];
	for (let i = 0; i < count; i++) {
		const at = start + i * 14;
		if (key.readUInt16LE(at + 8) === kind)
			names.push(key.toString("latin1", at, at + 8).replace(/\0.*/, ""));
	}
	return names;
}

for (const [folder, game, known] of [
	// the monadic deva's own art has a black haze around it, so the older one is drawn (CREATUREART-1)
	["Icewind Dale Enhanced Edition", "iwdee", ["7F3C"]],
	["Baldur's Gate Enhanced Edition", "bgee", ["7F3C", "7D04"]], // and the harlot has no art
	["Baldur's Gate II Enhanced Edition", "bg2ee", []],
])
	test(`every creature of ${folder} is drawn from the art that its file names`, {
		skip:
			(process.env.GRB_TEST_EE !== "1" && "GRB_TEST_EE") ||
			(!existsSync(join(gameFolder(folder) ?? "", "chitin.key")) && "not installed"),
	}, async (t) => {
		const { bootInstall } = await import("@gemrb-js/zone-check/boot");
		const root = gameFolder(folder);
		const engine = await bootInstall(root);
		t.after(() => engine.close?.());
		const body = bodies(game);
		const files = new Set(namesOf(root, INI).map((name) => name.toUpperCase()));
		const worn = new Set();
		for (const name of namesOf(root, CRE)) {
			const bytes = await engine.scheduler.getBytes(name, CRE);
			if (bytes?.length > 0x2c)
				worn.add(new DataView(bytes.buffer, bytes.byteOffset).getUint32(0x28, true));
		}
		assert.ok(worn.size > 200, `${worn.size} animations`);
		const wrong = [];
		for (const id of worn) {
			const name = id.toString(16).toUpperCase().padStart(4, "0");
			if (!files.has(name)) continue;
			const text = Buffer.from(await engine.scheduler.getBytes(name, INI)).toString("latin1");
			const own = text.match(/^[ \t]*resref[ \t]*=[ \t]*(\w+)/im)?.[1].toUpperCase();
			const drawn = body(id)?.prefixes[0].toUpperCase();
			if (own && !drawn?.startsWith(own) && !own.startsWith(drawn)) wrong.push(name);
		}
		assert.deepEqual(wrong.sort(), known.toSorted());
	});
