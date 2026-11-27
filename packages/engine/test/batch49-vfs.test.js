// Batch 49 VFS path helpers (round 425, partial): PathAppend/PathJoin/
// PathJoinExt/FixPath/ExtractFileFromPath/ResolveFilePath. The filesystem
// operations are the platform seam (@grb/platform-* adapters).
// SPDX-License-Identifier: GPL-2.0-or-later

import assert from "node:assert/strict";
import test from "node:test";

import { fileModificationTime, setPlatformFilesystem } from "../src/core/System/VFS.js";
import {
	extractFileFromPath,
	fixPath,
	pathAppend,
	pathJoin,
	pathJoinExt,
	resolveFilePath,
} from "../src/index.js";

test("PathAppend delimiter handling (VFS.cpp:285–296)", () => {
	assert.equal(pathAppend("a", "b"), "a/b");
	assert.equal(pathAppend("a/", "b"), "a/b");
	assert.equal(pathAppend("a", "/b"), "a/b");
	assert.equal(pathAppend("", "b"), "b");
	assert.equal(pathAppend("a", ""), "a");
});

test("PathJoin / PathJoinExt (VFS.h:68–98)", () => {
	assert.equal(pathJoin("a", "b", "c"), "a/b/c");
	assert.equal(pathJoinExt("/game", "BALDUR", "gam"), "/game/BALDUR.gam");
	assert.equal(pathJoinExt("/game", "BALDUR", ""), "/game/BALDUR");
});

test("FixPath collapses + trims delimiters (VFS.cpp:377–411)", () => {
	assert.equal(fixPath("a//b"), "a/b");
	assert.equal(fixPath("a///b"), "a/b");
	assert.equal(fixPath("a/b/"), "a/b");
	assert.equal(fixPath("a///"), "a");
	assert.equal(fixPath(""), "");
});

test("ExtractFileFromPath (VFS.cpp:428–437)", () => {
	assert.equal(extractFileFromPath("/game/data/BALDUR.gam"), "BALDUR.gam");
	assert.equal(extractFileFromPath("BALDUR.gam"), "BALDUR.gam");
	assert.equal(extractFileFromPath("a:b"), "b", "path-list separator fallback");
});

test("ResolveFilePath ~ expansion + FixPath (VFS.cpp:413–426)", () => {
	assert.equal(resolveFilePath("~/saves", "/home/user"), "/home/user/saves");
	assert.equal(resolveFilePath("/game//data/"), "/game/data");
	assert.equal(resolveFilePath("~/x", ""), "~/x", "no home → unchanged");
});

test("FileModificationTime returns local tm fields for Date and epoch metadata", (t) => {
	const date = new Date(2025, 0, 1, 12, 34, 56, 789);
	const standardOffset = Math.min(
		new Date(2025, 0, 1).getTimezoneOffset(),
		new Date(2025, 6, 1).getTimezoneOffset(),
	);
	const expected = {
		tm_sec: 56,
		tm_min: 34,
		tm_hour: 12,
		tm_mday: 1,
		tm_mon: 0,
		tm_year: 125,
		tm_wday: 3,
		tm_yday: 0,
		tm_isdst: date.getTimezoneOffset() > standardOffset ? 1 : 0,
	};
	t.after(() => setPlatformFilesystem(null));
	for (const value of [date, date.getTime()]) {
		setPlatformFilesystem({
			modificationTimeSync(path) {
				assert.equal(path, "save/slot/BALDUR.bmp");
				return value;
			},
		});
		assert.deepEqual(fileModificationTime("save/slot/BALDUR.bmp"), expected);
	}
});

test("FileModificationTime returns null when metadata is absent or unusable", (t) => {
	t.after(() => setPlatformFilesystem(null));
	for (const provider of [
		undefined,
		() => null,
		() => Number.NaN,
		() => {
			throw new Error("stat failed");
		},
	]) {
		setPlatformFilesystem(
			provider ? { modificationTimeSync: provider } : { existsSync: () => false },
		);
		assert.equal(fileModificationTime("save/slot/BALDUR.bmp"), null);
	}
});
