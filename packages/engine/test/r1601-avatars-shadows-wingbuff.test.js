// SPDX-License-Identifier: GPL-2.0-or-later
// r1601 — CharAnimations AvatarTableLoader shadows.2da + wingbuff.2da merges
// (CharAnimations.cpp:193–228), previously recorded as "NOT ported" in
// Avatars.js. shadows.2da maps an animId row name to a shadow BAM resref
// (:181–197); wingbuff.2da ORs its FLAGS column into the row's Flags
// (:199–216). Both walk the sorted avatar table with the `id < AnimID →
// break` early-out (:124–126 sort). Also pins the boot factory mapping the
// merged fields into AvatarStruct (boot.js createCharAnimationsFactory).

import assert from "node:assert/strict";
import test from "node:test";

import {
	avatarTablesFromUnhardcoded,
	findAvatarRow,
	parseAvatarTables,
} from "../src/core/Avatars.js";
import { UNHARDCODED_BG2EE } from "../src/data/unhardcoded/index.js";

const SYN_AVATARS = `2DA V1.0
*
		AT_1	AT_2	AT_3	AT_4	TYPE	SPACE	PALETTE	SIZE
0x0100	P100	P100	P100	P100	13	0	0	*
0x0200	P200	P200	P200	P200	13	0	1	*
0x1100	MTAN	MTAN	MTAN	MTAN	11	3	1	*
`;

const SYN_SHADOWS = `2DA V1.0
*
	SHADOW
0x0100	SPSHADOW
0x0200	SPSHADOW
0x0150	SPSHOULDDNOTMATCH
junk	SPSJUNK
`;

const SYN_WINGBUFF = `2DA V1.0
0
	FLAGS
0x1100	0x1000
0x0200	0x2
`;

test("r1601 shadows.2da merge: exact animId rows get the shadow resref (CharAnimations.cpp:193–209)", () => {
	const rows = parseAvatarTables({
		avatarsText: SYN_AVATARS,
		shadowsText: SYN_SHADOWS,
	});
	assert.equal(findAvatarRow(rows, 0x0100).shadowAnimation, "SPSHADOW");
	assert.equal(findAvatarRow(rows, 0x0200).shadowAnimation, "SPSHADOW");
	// 0x0150 matches no row exactly (0x150 < 0x200 breaks the scan); a junk
	// row name parses as id 0 and also matches nothing (smallest row is 0x100)
	assert.equal(findAvatarRow(rows, 0x1100).shadowAnimation, "");
});

test("r1601 wingbuff.2da merge: FLAGS column is OR-ed into the row flags (:199–216)", () => {
	const rows = parseAvatarTables({
		avatarsText: SYN_AVATARS,
		wingbuffText: SYN_WINGBUFF,
	});
	assert.equal(findAvatarRow(rows, 0x1100).flags & 0x1000, 0x1000);
	assert.equal(findAvatarRow(rows, 0x0200).flags & 0x2, 0x2);
	assert.equal(findAvatarRow(rows, 0x0100).flags, 0);
});

test("r1601 missing shadows/wingbuff tables are tolerated like LoadTable() null (:181,:199)", () => {
	const rows = parseAvatarTables({ avatarsText: SYN_AVATARS });
	assert.equal(findAvatarRow(rows, 0x0100).shadowAnimation, "");
	assert.equal(findAvatarRow(rows, 0x0100).flags, 0);
});

test("r1601 vendored bg2ee/shared tables apply shadows + wingbuff", () => {
	const rows = avatarTablesFromUnhardcoded({}, UNHARDCODED_BG2EE);
	// shared/shadows.2da: 0x0100/0x0200 → SPSHADOW
	assert.equal(findAvatarRow(rows, 0x0100).shadowAnimation, "SPSHADOW");
	assert.equal(findAvatarRow(rows, 0x0200).shadowAnimation, "SPSHADOW");
	// DOOMSHADOW-1: the doom guards are armor without a body, and their files say `shadow=`: none
	assert.deepEqual(
		[0x6403, 0x6404, 0x6405, 0x6406].map((id) => findAvatarRow(rows, id).shadowAnimation),
		["CSHD", "SSHD", "", ""],
	);
	// bg2ee/wingbuff.2da: 0x1100/0x1300/0x7300 → 0x1000
	for (const id of [0x1100, 0x1300, 0x7300]) {
		assert.equal(findAvatarRow(rows, id).flags & 0x1000, 0x1000, `0x${id.toString(16)}`);
	}
	// a plain humanoid row keeps the defaults
	const knight = findAvatarRow(rows, 0x2300); // MDKN
	assert.equal(knight.shadowAnimation, "");
	assert.equal(knight.flags & 0x1000, 0);
});

test("r1601 boot factory maps shadowAnimation + flags into AvatarStruct", async () => {
	const { createCharAnimationsFactory } = await import("../src/boot.js");
	const rows = avatarTablesFromUnhardcoded({}, UNHARDCODED_BG2EE);
	const factory = createCharAnimationsFactory(rows, {});
	const anims = factory(0x1100, 0);
	assert.equal(anims.AvatarTable[anims.AvatarsRowNum].AnimID, 0x1100);
	assert.equal(anims.AvatarTable[anims.AvatarsRowNum].ShadowAnimation, "");
	assert.equal(anims.AvatarTable[anims.AvatarsRowNum].Flags & 0x1000, 0x1000);
	const shadowed = factory(0x0100, 0);
	assert.equal(shadowed.AvatarTable[shadowed.AvatarsRowNum].ShadowAnimation, "SPSHADOW");
});
