// SPDX-License-Identifier: GPL-2.0-or-later
// ANIMSOUND-1: the INI file of an animation lists the creature's sounds; the 2DA is asked where it does not.

import assert from "node:assert/strict";
import test from "node:test";
import { readAnimationSounds } from "../src/core/AnimationSounds.js";
import { IE_ANI } from "../src/core/CharAnimations.js";
import { GameData } from "../src/core/GameData.js";
import { GFFlags } from "../src/core/globals.js";
import { Actor, Verbal } from "../src/core/Scriptable/Actor.js";
import { MemoryStream } from "../src/core/Streams/MemoryStream.js";
import { IE } from "../src/includes/ie_stats.js";
import { SClassID } from "../src/includes/SClassID.js";

const WYVERN = [
	"// a comment",
	"[general]",
	"animation_type=A000",
	"[monster_large16]",
	"resref=MWYV",
	"[sounds]",
	"attack=wyv03,blank",
	"attack_frame=2,0",
	"attack_slash=wyv05",
	"attack_backslash=",
	"damage=wyv07, wyv08",
	"die=gone1,wyv09",
	"battle_cry=gone1,gone2",
	"shoot=blank",
].join("\r\n");
const HAVE = ["wyv03", "wyv05", "wyv07", "wyv08", "wyv09"];

test("ANIMSOUND-1: the sounds section gives each slot its list", () => {
	const sounds = readAnimationSounds(WYVERN, (ref) => HAVE.includes(ref));
	assert.deepEqual(sounds.get("attack"), ["wyv03", ""], "blank is a time without a sound");
	assert.deepEqual(sounds.get("attack_slash"), ["wyv05"]);
	assert.deepEqual(sounds.get("damage"), ["wyv07", "wyv08"]);
	assert.deepEqual(sounds.get("die"), ["wyv09"], "a file the game does not have is no choice");
	assert.equal(sounds.has("battle_cry"), false, "none of them there: the 2DA has to tell");
	assert.deepEqual(sounds.get("shoot"), [""], "silence on purpose");
	assert.deepEqual(
		[sounds.get("attack_backslash"), sounds.get("selection")],
		[[], []],
		"empty: silent",
	);
	assert.equal(
		readAnimationSounds("[general]\nresref=MWYV", () => true),
		null,
	);
});

test("ANIMSOUND-1: GameData reads the file named after the animation once", () => {
	const asked = [];
	const gameData = new GameData({
		exists: (ref, type) =>
			type === SClassID.IE_INI_CLASS_ID ? ref === "A000" || ref === "0101" : HAVE.includes(ref),
		getResourceStream: (ref) => {
			asked.push(ref);
			return ref === "A000" ? new MemoryStream(ref, Uint8Array.from(Buffer.from(WYVERN))) : null;
		},
	});
	for (const again of [1, 2])
		assert.deepEqual(
			gameData.getAnimationSounds(0xa000).get("attack_slash"),
			["wyv05"],
			`${again}`,
		);
	assert.equal(gameData.getAnimationSounds(0x7b01), null, "no such file");
	assert.equal(gameData.getAnimationSounds(0x101), null, "one that cannot be read");
	assert.equal(gameData.getAnimationSounds(0x101), null);
	assert.deepEqual(asked, ["A000", "0101"]);
	assert.equal(gameData.animationSounds.size, 3, "one entry for each animation");
});

/** A wyvern whose 2DA answers with the name of the row's number. */
function wyvern({ features = [], stance = IE_ANI.ATTACK_SLASH } = {}) {
	const played = [];
	const sounds = readAnimationSounds(WYVERN.replace(",blank", ""), (ref) => HAVE.includes(ref));
	const a = new Actor({
		hasFeature: (flag) => features.includes(flag),
		playSound: (ref) => played.push(ref),
		gameData: {
			getAnimationSounds: (id) => (id === 0xa000 ? sounds : null),
			loadTable: (name) =>
				name === "MWYV"
					? { getColumnCount: () => 1, queryField: (row) => `TABLE${row}`, getRowName: () => "" }
					: null,
			getSwingCount: () => -2,
		},
	});
	a.setBase(IE.IE_ANIMATION_ID, 0xa000);
	a.Modified[IE.IE_ANIMATION_ID] = 0xa000;
	a.getAnims = () => ({ ResRefBase: "MWYV" });
	a.getStance = () => stance;
	a.verbalConstant = () => false;
	const ask = (verbal) => {
		const sound = { ref: "?" };
		return [a.getSoundFrom2DA(sound, verbal), sound.ref];
	};
	return { a, ask, played };
}

test("ANIMSOUND-1: a creature takes its sounds from there, and from the 2DA where the list has none", () => {
	const { a, ask } = wyvern();
	assert.deepEqual(ask(Verbal.Die), [true, "wyv09"]);
	assert.deepEqual(ask(Verbal.Select3), [true, ""], "silent, though the 2DA has a sound");
	assert.deepEqual(ask(Verbal.BattleCry), [true, "TABLE34"]);
	const damage = new Set(Array.from({ length: 60 }, () => ask(Verbal.Damage)[1]));
	assert.deepEqual([...damage].sort(), ["wyv07", "wyv08"], "one of several at random");
	a.Modified[IE.IE_ANIMATION_ID] = 0x7b01; // polymorphed
	assert.deepEqual(ask(Verbal.Die), [true, "TABLE10"]);
	const icewind = wyvern({ features: [GFFlags.RESDATA_INI] });
	assert.deepEqual(icewind.ask(Verbal.Die), [true, "TABLE10"], "Icewind Dale has one file for all");
});

test("ANIMSOUND-1: a swing makes the sound of its own movement, or the general one", () => {
	const swing = (stance) => {
		const { a, played } = wyvern({ stance });
		a.playSwingSound({ itemtype: 0 });
		return played.filter(Boolean);
	};
	assert.deepEqual(new Set(swing(IE_ANI.ATTACK_SLASH)), new Set(["wyv05"]));
	assert.deepEqual(new Set(swing(IE_ANI.ATTACK_BACKSLASH)), new Set(["wyv03"]));
});

test("DEATHSOUND-1: a creature without last words makes its death sound, and one with words speaks them", () => {
	const dies = (words) => {
		const { a, played } = wyvern();
		a.verbalConstant = (verbal) => verbal === Verbal.Die && words;
		a.die(null);
		return played.filter(Boolean);
	};
	assert.deepEqual(dies(false), ["wyv09"], "upstream: silence (Actor.cpp:5625)");
	assert.deepEqual(dies(true), []);
});
