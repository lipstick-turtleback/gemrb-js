// SPDX-License-Identifier: GPL-2.0-or-later
import assert from "node:assert/strict";
import test from "node:test";
import "../testing/jsx-hooks.mjs";
import { gameIdOf, gatherGames, openLibrary, titleOf } from "./library.js";

const { about, when } = await import("./game-list.jsx");

function memory(records = []) {
	const kept = new Map(records.map((one) => [one.id, one]));
	return {
		all: async () => [...kept.values()],
		get: async (id) => kept.get(id),
		put: async (record) => void kept.set(record.id, record),
		delete: async (id) => void kept.delete(id),
	};
}
const noFolder = { read: async () => null, forget: async () => {} };

test("a game is known by its chitin.key, wherever it lies", async () => {
	const files = (text) => ({
		open: async () => ({
			size: text.length,
			read: async () => new TextEncoder().encode(text),
		}),
	});
	const id = await gameIdOf(files("KEY one"));
	assert.match(id, /^[0-9a-f]{16}$/);
	assert.equal(await gameIdOf(files("KEY one")), id);
	assert.notEqual(await gameIdOf(files("KEY two")), id);
});

test("the last game comes first, and its folder and copy are one game", async () => {
	let time = 1000;
	const library = openLibrary({
		records: memory(),
		copies: async () => [{ namespace: "ns", label: "BG2EE", bytes: 5 }],
		old: noFolder,
		now: () => time++,
	});
	await library.remember("a", { label: "BG2EE", way: "folder", folder: { name: "BG2EE" } });
	await library.note("a", { type: "bg2ee" });
	await library.remember("b", { label: "IWD2", way: "folder", folder: { name: "IWD2" } });
	await library.note("a", { copy: "ns" });
	assert.deepEqual(
		(await library.list()).map(({ id, way, copyBytes }) => [id, way, copyBytes]),
		[
			["b", "folder", undefined],
			["a", "folder", 5],
		],
	);
	await library.remember("a", { label: "BG2EE", way: "copy", copy: "ns" });
	const [first] = await library.list();
	assert.deepEqual([first.id, first.way, first.folder.name], ["a", "copy", "BG2EE"]);
	assert.equal(titleOf(first), "Baldur’s Gate II", "what was known of it stays");
	await library.forget(first);
	assert.deepEqual(
		(await library.list()).map(({ id, way }) => [id, way]),
		[
			["b", "folder"],
			["", "copy"],
		],
		"a copy that no game claims still can be played",
	);
});

test("what was kept before there was a library is offered, and a copy that is gone is not", () => {
	const copies = [{ namespace: "old", label: "BG", date: "2026-12-01", bytes: 7 }];
	const records = [
		{ id: "a", label: "A", way: "copy", copy: "gone", played: 9 },
		{ id: "b", label: "B", way: "copy", copy: "gone", folder: { name: "B" }, played: 8 },
	];
	assert.deepEqual(
		gatherGames(records, copies, { name: "Last" }).map(({ label, way }) => [label, way]),
		[
			["BG", "copy"],
			["B", "folder"],
			["Last", "folder"],
		],
	);
	assert.equal(gatherGames(records, [], { name: "B" }).length, 1, "the same folder");
});

test("a browser without storage plays all the same", async () => {
	const refuse = async () => {
		throw new Error("storage is off");
	};
	const library = openLibrary({
		records: { all: refuse, get: refuse, put: refuse, delete: refuse },
		copies: refuse,
		old: { read: refuse, forget: refuse },
	});
	await library.remember("a", { label: "A", way: "folder", folder: { name: "A" } });
	assert.deepEqual(await library.list(), []);
});

test("the line under a game says when it was played and what is kept of it", () => {
	const now = new Date(2027, 0, 10, 12).getTime();
	const before = (days) => new Date(2027, 0, 10 - days, 20).getTime();
	assert.deepEqual(
		[0, 1, 5].map((days) => when(before(days), now)),
		["today", "yesterday", "5 days ago"],
	);
	assert.match(when(before(60), now), /^on Nov 11, 2026$/);
	const game = { id: "a", label: "BG2EE", played: before(1), way: "folder" };
	assert.equal(about(game, now), "Played yesterday");
	assert.equal(about({ ...game, saves: 1 }, now), "Played yesterday · 1 save");
	assert.equal(about({ ...game, id: "" }, now), "BG2EE");
});
