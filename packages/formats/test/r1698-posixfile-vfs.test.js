// r1698: PosixFile stdio laws and VFS FileModificationTime (docs/engine/archive/audits/audit-platform-shims-2026-12-02.md F3–F6).
// SPDX-License-Identifier: GPL-2.0-or-later

import assert from "node:assert/strict";
import test from "node:test";
import { MemoryFilesystem } from "../src/core/Resources/memory-fs.js";
import { PosixFile } from "../src/core/Streams/PosixFile.js";
import { fileModificationTime, setPlatformFilesystem } from "../src/core/System/VFS.js";

function withFs(files = {}) {
	const fs = new MemoryFilesystem();
	for (const [path, bytes] of Object.entries(files)) fs.writeFileSync(path, bytes);
	setPlatformFilesystem(fs);
	return fs;
}

test("F3: fseek before the start fails (EINVAL) and keeps the position (PosixFile.cpp:68–81)", () => {
	withFs({ "a.bin": new Uint8Array([1, 2, 3, 4]) });
	const f = new PosixFile();
	assert.equal(f.openRO("a.bin"), true);
	assert.equal(f.seekStart(2), true);
	assert.equal(f.seekCurrent(-3), false);
	assert.equal(f.seekStart(-1), false);
	assert.equal(f.seekEnd(-5), false);
	assert.deepEqual([...f.read(2)], [3, 4], "the position stayed at 2");
	assert.equal(f.seekEnd(4), true, "past the end is allowed");
	f.close();
	setPlatformFilesystem(null);
});

test("F4: Length seeks back to 0 like PosixFile::Length (PosixFile.cpp:33–40)", () => {
	withFs({ "b.bin": new Uint8Array([9, 8, 7]) });
	const f = new PosixFile();
	f.openRO("b.bin");
	f.seekStart(2);
	assert.equal(f.length(), 3);
	assert.deepEqual([...f.read(1)], [9], "read from 0 again");
	f.close();
	setPlatformFilesystem(null);
});

test('F5: a stream opened with OpenNew (fopen "wb") is write-only', () => {
	const fs = withFs();
	const f = new PosixFile();
	assert.equal(f.openNew("c.bin"), true);
	assert.equal(f.write(new Uint8Array([5, 6])), 2);
	f.seekStart(0);
	assert.equal(f.read(2).length, 0, "fread on a write-only stream returns 0");
	f.close();
	assert.deepEqual([...fs.openSync("c.bin").readSync(0, 2)], [5, 6], "fclose flushed it");
	setPlatformFilesystem(null);
});

test("F6: FileModificationTime reports tm_isdst like localtime (VFS.cpp:231–283)", () => {
	const jan = new Date(2026, 0, 15, 12, 0, 0);
	const jul = new Date(2026, 6, 15, 12, 0, 0);
	setPlatformFilesystem({
		modificationTimeSync: (p) => (p === "jan" ? jan : jul),
	});
	const standard = Math.max(jan.getTimezoneOffset(), jul.getTimezoneOffset());
	for (const [name, date] of [
		["jan", jan],
		["jul", jul],
	]) {
		const tm = fileModificationTime(name);
		assert.equal(tm.tm_isdst, date.getTimezoneOffset() < standard ? 1 : 0, name);
		assert.equal(tm.tm_mon, date.getMonth());
	}
	if (jan.getTimezoneOffset() !== jul.getTimezoneOffset()) {
		// a DST zone: exactly one of the two dates is DST
		assert.equal(fileModificationTime("jan").tm_isdst + fileModificationTime("jul").tm_isdst, 1);
	}
	setPlatformFilesystem(null);
});
