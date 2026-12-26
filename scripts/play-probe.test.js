// SPDX-License-Identifier: GPL-2.0-or-later
import assert from "node:assert/strict";
import test from "node:test";
import { lateReads, median, picturesIn } from "../tools/play-probe.mjs";

test("a profile is cut into its drawn pictures, the slowest first", () => {
	const node = (id, functionName, ...children) => ({ id, callFrame: { functionName }, children });
	const profile = {
		nodes: [
			node(1, "(root)", 2, 5),
			node(2, "frameBody", 3),
			node(3, "draw", 4),
			node(4, "draw"),
			node(5, "idle"),
		],
		samples: [3, 5, 4, 2, 5],
		timeDeltas: [1000, 2000, 1000, 5000, 3000],
		startTime: 0,
	};
	const pictures = picturesIn(profile);
	assert.deepEqual(
		pictures.map(({ ms }) => ms),
		[8, 2],
	);
	assert.deepEqual([...pictures[0].by], [["draw", 5]], "once, however deep it calls itself");
	assert.equal(pictures[0].at, 0.004);
});

test("a late read is a file's first, inside a picture, after the start", () => {
	const read = (at, name, inside) => ({ at, name, inside });
	const log = [
		read(1, "A", true),
		read(2, "B", false),
		read(5, "B", true),
		read(6, "A", true),
		read(7, "C", true),
		read(8, "D", true),
		read(9, "D", false),
	];
	assert.deepEqual(
		lateReads(log, 4).map(({ name, known }) => [name, known]),
		[
			["C", false],
			["D", true],
		],
	);
});

test("the middle time is not moved by one slow picture", () => {
	const times = [3, 900, 2, 4, 3];
	assert.equal(median(times), 3);
	assert.deepEqual(times, [3, 900, 2, 4, 3], "the list stays as it is");
});
