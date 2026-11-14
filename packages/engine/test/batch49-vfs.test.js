// Batch 49 VFS path helpers (round 425, partial): PathAppend/PathJoin/
// PathJoinExt/FixPath/ExtractFileFromPath/ResolveFilePath. The filesystem
// operations are the platform seam (@grb/platform-* adapters).
// SPDX-License-Identifier: GPL-2.0-or-later

import assert from "node:assert/strict";
import test from "node:test";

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
