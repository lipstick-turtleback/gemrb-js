// SPDX-License-Identifier: GPL-2.0-or-later
// The corrections of each game against its own files: the numbers of texts, and the places of controls.
import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import test from "node:test";
import { bootEngine, CHU_CONTROL, extToType, parseChu } from "@gemrb-js/engine";
import { bg2ee } from "@gemrb-js/game-profiles/bg2ee.js";
import { bgee } from "@gemrb-js/game-profiles/bgee.js";
import { iwdee } from "@gemrb-js/game-profiles/iwdee.js";
import { gameFolder } from "@gemrb-js/test-kit/game-folder";

const GAMES = {
	iwdee: { folder: gameFolder("Icewind Dale Enhanced Edition/"), profile: iwdee },
	bg2ee: { folder: gameFolder("Baldur's Gate II Enhanced Edition/"), profile: bg2ee },
	bgee: { folder: gameFolder("Baldur's Gate Enhanced Edition/"), profile: bgee },
};
const skip =
	process.env.GRB_TEST_EE !== "1" ||
	[GAMES.bg2ee, GAMES.bgee].some(({ folder }) => !existsSync(`${folder}chitin.key`));

// A missing optional installation must not suppress the other games.
const none = () => {};
const quiet = {
	warning: none,
	debug: none,
	message: none,
	error: none,
	once: none,
	getLevel: () => 0,
};
/** Starts a game. Two engines share the table of files, so the one before must not be used any more. */
async function boot(type) {
	const { folder } = GAMES[type];
	const { nodeCompression } = await import("@gemrb-js/platform-node/compression");
	const { NodeFilesystem } = await import("@gemrb-js/platform-node/filesystem");
	const config = { gamePath: folder };
	return bootEngine({
		filesystem: new NodeFilesystem(folder),
		compression: nodeCompression,
		config,
		logger: quiet,
	});
}

/** The same words, whatever their case and without the mark before the names of the main buttons. */
const plain = (text) =>
	text
		.replace(/^\[[A-Z ]+\]/, "")
		.trim()
		.toLowerCase();
const sameText = (a, b) => plain(a) === plain(b);

/** BG2:EE's numbers of the texts that BG1:EE says in other words. */
// The five save labels use the longer rules names and the two heroes have different biographies.
const REWORDED = [
	2242, 5277, 5278, 5279, 5282, 5292, 30975, 30982, 30984, 32097, 33347, 44200, 48806, 56910, 60420,
	77525, 80749,
];

/** Nothing to compare: a token alone, and a text that BG2:EE's file marks as blank. */
const BLANK = [28337, 62016];

/** Page of a profile → the window it is for. */
const PAGES = {
	inventory: ["GUIINV", 2],
	records: ["GUIREC", 2],
	journal: ["GUIJRNL", 2],
	storeBuy: ["GUISTORE", 2],
	storeItem: ["GUISTORE", 12],
	menu: ["GUIOPT", 2],
	video: ["GUIOPT", 6],
	sound: ["GUIOPT", 7],
	gameplay: ["GUIOPT", 8],
	feedback: ["GUIOPT", 9],
	pause: ["GUIOPT", 10],
	voices: ["GUIOPT", 12],
};

test("each number of a text is that of the same text in the other game (BGEE-TEXT-1)", {
	skip,
}, async () => {
	const there = await boot("bg2ee");
	const texts = new Map(
		Object.keys(bgee.texts).map((ref) => [ref, there.getString(Number(ref)) ?? ""]),
	);
	const here = await boot("bgee");
	const of1 = { at: (ref) => here.getString(ref) ?? "" };
	const wrong = [];
	for (const [from, to] of Object.entries(bgee.texts)) {
		if (BLANK.includes(Number(from))) continue;
		const [text, own] = [texts.get(from), of1.at(to)];
		if (!own || (!sameText(text, own) && !REWORDED.includes(Number(from))))
			wrong.push(`${from} → ${to}: ${text.slice(0, 60)} | ${own.slice(0, 60)}`);
	}
	assert.deepEqual(wrong, []);
	for (const [pack, rows] of Object.entries(bgee.captions))
		for (const [at, ref] of Object.entries(rows))
			assert.ok(of1.at(ref), `${pack} ${at} has a text`);
	for (const ref of bgee.chapters.refs) assert.ok(of1.at(ref), `chapter ${ref}`);
});

test("the hints of BG1:EE are those of BG2:EE's table, which its own table no longer names (LOADHINT-1)", {
	skip,
}, async () => {
	/** The words alone: one hint has its punctuation changed, another a word less. */
	const words = (text) => text.toLowerCase().match(/[a-z0-9]+/g) ?? [];
	const table = (eng) => {
		const hints = eng.gameData.loadTable("loadhint");
		return Array.from({ length: hints.getRowCount() }, (_, row) =>
			words(eng.getString(Number(hints.queryField(row, 0))) ?? ""),
		);
	};
	const alike = (a, b) => a.filter((word) => b.includes(word)).length >= 0.9 * a.length;
	const there = table(await boot("bg2ee"));
	const here = await boot("bgee");
	const own = table(here);
	for (const ref of bgee.hints) {
		const hint = words(here.getString(ref) ?? "");
		assert.ok(hint.length > 5, `${ref} has a text`);
		assert.ok(
			there.some((other) => alike(hint, other)),
			`${ref}: ${hint.join(" ")}`,
		);
		assert.ok(
			!own.some((line) => line.length > 5 && alike(hint, line)),
			`${ref} is not in the table`,
		);
	}
});

for (const [type, { profile }] of Object.entries(GAMES)) {
	test(`every moved control of ${type} exists and stays inside its window`, {
		skip: process.env.GRB_TEST_EE !== "1" || !existsSync(GAMES[type].folder + "chitin.key"),
	}, async () => {
		const eng = await boot(type);
		assert.equal(eng.gameType, type);
		let checked = 0;
		for (const [page, [pack, id]] of Object.entries(PAGES)) {
			const places = profile.places[page];
			if (!places) continue;
			const { windows, controls: all } = parseChu(
				eng.scheduler.getBytesSync(pack, extToType("chu")),
				pack,
			);
			const window = windows.find((w) => w.windowId === id);
			const controls = new Map(
				all
					.slice(window.firstControlIndex, window.firstControlIndex + window.controlCount)
					.map((c) => [c.controlId, { x: c.x, y: c.y, w: c.width, h: c.height }]),
			);
			const now = new Map();
			for (const [control, x, y, w, h] of places) {
				const was = now.get(control) ?? controls.get(control);
				assert.ok(was, `${pack} ${id}: ${page} names ${control}`);
				now.set(control, { x: x ?? was.x, y: y ?? was.y, w: w ?? was.w, h: h ?? was.h });
				checked++;
			}
			for (const [control, { x, y, w, h }] of now) {
				const inside = x >= 0 && y >= 0 && x + w <= window.width && y + h <= window.height;
				assert.ok(inside, `${pack} ${id}: ${control} at ${x},${y} ${w}x${h}`);
			}
		}
		for (const [pack, rows] of Object.entries(profile.bars)) {
			const chu = parseChu(eng.scheduler.getBytesSync(pack, extToType("chu")), pack);
			for (const [at, [x, y, h]] of Object.entries(rows)) {
				const [id, control] = at.split(":").map(Number);
				const window = chu.windows.find((w) => w.windowId === id);
				const own = chu.controls
					.slice(window.firstControlIndex, window.firstControlIndex + window.controlCount)
					.find((c) => c.controlId === control);
				assert.equal(own?.type, CHU_CONTROL.SCROLLBAR, `${pack} ${at} is a scroll bar`);
				assert.ok(
					y > own.y - 10 && y + h < own.y + own.height + 10, // one is 9 longer, to fill its frame
					`${pack} ${at} has the length it had`,
				);
				assert.ok(x <= own.x && x > own.x - 10, `${pack} ${at} stays near its place`);
			}
		}
		if (type === "iwdee") {
			for (const [page, list] of Object.entries(profile.optionRows)) {
				const [pack, id] = PAGES[page];
				const chu = parseChu(eng.scheduler.getBytesSync(pack, extToType("chu")), pack);
				const w = chu.windows.find((w) => w.windowId === id);
				const controls = chu.controls.slice(
					w.firstControlIndex,
					w.firstControlIndex + w.controlCount,
				);
				for (const [box, buddy, name] of list)
					for (const cid of [box, buddy, 0x10000000 + name])
						assert.ok(
							controls.some((c) => c.controlId === cid),
							page + " control " + cid,
						);
			}
			for (const ref of Object.values(profile.texts)) assert.ok(eng.getString(ref), "text " + ref);
		}
		assert.ok(checked > 100, `${checked} places`);
	});
}
