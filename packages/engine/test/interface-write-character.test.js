// SPDX-License-Identifier: GPL-2.0-or-later
import assert from "node:assert/strict";
import test from "node:test";
import { GFFlags } from "@gemrb-js/formats/core/globals.js";
import { writeCharacter } from "../src/core/Interface.js";

test("WriteCharacter lands the .chr in the profile dir on EE and writes the .bio (Interface.cpp:3780–3811)", () => {
	const written = [];
	const services = {
		config: { GamePath: "/game", GameCharactersPath: "characters", GameProfile: "gemrb" },
		hasFeature: (flag) => flag === GFFlags.HAS_EE_EFFECTS,
		putActor: () => new Uint8Array([1, 2, 3]),
		getString: (ref) => `bio-${ref}`,
		userProfilePath: "profile",
		writeFile: (path, bytes) => {
			written.push([path, bytes]);
			return true;
		},
	};
	const actor = { getVerbalConstant: () => 500 };
	assert.equal(writeCharacter(services, "ann", actor), 0);
	// HAS_EE_EFFECTS clears the game path (:3789)
	assert.deepEqual(
		written.map(([p]) => p),
		["profile/gemrb/characters/ann.chr", "profile/gemrb/characters/ann.bio"],
	);
	assert.equal(written[1][1].length, 7, "the biography body is written as bytes");
});

test("classic games export to the game dir and NO_BIOGRAPHY skips the bio (:3789, :3805)", () => {
	const written = [];
	const services = {
		config: { GamePath: "/game", GameCharactersPath: "characters", GameProfile: "gemrb" },
		hasFeature: (flag) => flag === GFFlags.NO_BIOGRAPHY,
		putActor: () => new Uint8Array([9]),
		getString: () => "x",
		writeFile: (path, bytes) => {
			written.push([path, bytes]);
			return true;
		},
	};
	assert.equal(writeCharacter(services, "ann", { getVerbalConstant: () => 1 }), 0);
	assert.deepEqual(
		written.map(([p]) => p),
		["/game/characters/ann.chr"],
	);
});

test("a failed write returns -1 and names the character (:3801–3804)", () => {
	const services = {
		config: { GamePath: "/game", GameCharactersPath: "characters", GameProfile: "gemrb" },
		hasFeature: () => false,
		putActor: () => new Uint8Array([9]),
		getString: () => "",
		writeFile: () => false,
	};
	assert.equal(writeCharacter(services, "ann", { getVerbalConstant: () => 1 }), -1);
	assert.equal(writeCharacter(services, "ann", null), -1);
});

test("UE-RES-2: BIOGRAPHY_RES writes the biography as .res (ResourceManager.cpp:61, Interface.cpp:3813)", () => {
	const written = [];
	const services = {
		config: { GamePath: "/game", GameCharactersPath: "characters", GameProfile: "gemrb" },
		hasFeature: (flag) => flag === GFFlags.BIOGRAPHY_RES,
		putActor: () => new Uint8Array([9]),
		getString: () => "x",
		writeFile: (path, bytes) => {
			written.push([path, bytes]);
			return true;
		},
	};
	assert.equal(writeCharacter(services, "ann", { getVerbalConstant: () => 1 }), 0);
	assert.deepEqual(
		written.map(([p]) => p),
		["/game/characters/ann.chr", "/game/characters/ann.res"],
	);
});
