// SPDX-License-Identifier: GPL-2.0-or-later
// Port addition: what the INI file of a creature's animation says of its sounds, steps and looks

/**
 * Port addition (rule 25; ANIMSOUND-1, FOOTSTEP-1, ANIMLOOK-1): the Enhanced Edition describes every animation in an INI
 * file named after its number (IESDP, ini_anim). Upstream reads none of it: it knows the creatures by the tables of the
 * older games, and what those lack is missing or guessed.
 *
 * @module core/AnimationFile
 */

import { parseIni } from "@gemrb-js/formats/plugins/INIImporter/INIImporter.js";

const SLOTS = Object.freeze([
	"attack",
	"attack_slash",
	"attack_backslash",
	"attack_jab",
	"shoot",
	"damage",
	"die",
	"battle_cry",
	"selection",
	"cast",
	"conjure",
	"head_turn",
	"emerge",
	"hide",
]);
/** Listed as one of several sounds, these are the times when the creature makes none. */
const SILENCE = /^(blank|nosound|\*+)$/i;
/** The letters that tell the variants of a sound apart: WAL_30, WAL_30A and so on (Actor.cpp:4700, 'a'-'g'). */
const LETTERS = "ABCDEFG";

/**
 * Port addition (rule 25; SOUNDNAME-1): the files a name stands for. Some lists of BG2:EE have a variant letter too many
 * (black01a for BLACK01) or too few (bf_md01 for BF_MD01A).
 * @returns {string[]} empty when the game has none of them
 */
function filesOf(name, exists) {
	if (exists(name)) return [name];
	const plain = name.replace(/[a-g]$/i, "");
	if (plain !== name && exists(plain)) return [plain];
	return [...LETTERS].map((letter) => name + letter).filter(exists);
}

/**
 * The sounds of each slot: one is picked at random, "" is silence, and so is an empty list. A slot that names only files
 * the game does not have is left out; BG2:EE has a few such, and its older 2DA knows the right names.
 * @param {string} text the INI file
 * @param {(ref: string) => boolean} exists whether the game has this sound
 * @returns {Map<string, string[]> | null} null for a file without sounds
 */
export function readAnimationSounds(text, exists) {
	const start = text.search(/^[ \t]*\[sounds\]/im);
	if (start < 0) return null;
	const ini = parseIni(text.slice(start).trimStart());
	const sounds = new Map();
	for (const slot of SLOTS) {
		const names = ini
			.getKeyAsString("sounds", slot)
			.split(",")
			.map((name) => name.trim())
			.filter(Boolean);
		const there = names.flatMap((name) => (SILENCE.test(name) ? [""] : filesOf(name, exists)));
		if (names.some((name) => !SILENCE.test(name)) && !there.some(Boolean)) continue;
		sounds.set(slot, there);
	}
	return sounds;
}

/** The names and numbers behind a key, which stand in the same order. */
const list = (text, key) =>
	(text.match(new RegExp(`^[ \t]*${key}[ \t]*=([^\r\n]*)`, "im"))?.[1] ?? "")
		.split(",")
		.map((entry) => entry.trim());

/**
 * Port addition (rule 25; SOUNDFRAME-1): the sounds that do not start with their movement but at a later picture of it.
 * @param {string} text the INI file
 * @param {(ref: string) => boolean} exists whether the game has this sound
 * @returns {Map<string, number>} the number of the picture, by slot and sound: "attack:red01"
 */
export function readSoundFrames(text, exists) {
	const late = new Map();
	const own = text.slice(Math.max(0, text.search(/^[ \t]*\[sounds\]/im))); // [general] has another cast_frame
	for (const slot of [...SLOTS, "fall"]) {
		const names = list(own, slot);
		for (const [i, entry] of list(own, `${slot}_frame`).entries()) {
			const frame = Number.parseInt(entry, 10);
			if (!names[i] || !(frame > 0)) continue;
			for (const file of filesOf(names[i], exists))
				late.set(`${slot}:${file.toLowerCase()}`, frame);
		}
	}
	return late;
}

/**
 * Port addition (rule 25; FALLSOUND-1): the sounds of the body as it hits the ground, one of which is picked at random.
 * @param {string} text the INI file
 * @param {(ref: string) => boolean} exists whether the game has this sound
 * @returns {string[]} empty for none
 */
export function readFall(text, exists) {
	return list(text, "fall").flatMap((name) =>
		name && !SILENCE.test(name) ? filesOf(name, exists) : [],
	);
}

/**
 * Port addition (rule 25; FOOTSTEP-1): how the creature sounds when it walks. Most files give no name; the
 * steps then come from the avatar table and the ground. "*" and "-" stand for a creature that makes none.
 * @param {string} text the INI file
 * @param {(ref: string) => boolean} exists whether the game has this sound
 * @returns {{sound: string | null, count: number, ticks: number}} no name: null; the number of its variants; the
 * ticks from one step to the next, 0 when the file does not say
 */
export function readFootsteps(text, exists) {
	const value = (key) =>
		text.match(new RegExp(`^[ \\t]*${key}[ \\t]*=[ \\t]*(\\S+)`, "im"))?.[1] ?? "";
	const ticks = Number.parseInt(value("sound_freq"), 10);
	const steps = { sound: null, count: 0, ticks: ticks > 0 ? ticks : 0 };
	const name = value("walk_sound");
	if (/^[-*]+$/.test(name)) steps.sound = "";
	else if (name && exists(name)) {
		steps.sound = name;
		steps.count = 1;
		for (const letter of LETTERS) {
			if (!exists(name + letter)) break;
			steps.count++;
		}
	}
	return steps;
}

/**
 * Port addition (rule 25; ANIMLOOK-1): how the creature is drawn, and what is left of it.
 * @typedef {object} AnimationLook
 * @property {boolean} translucent half can be seen through it
 * @property {boolean} lightSource day, night and shadows do not change its colors
 * @property {boolean} brightest it adds its light to what is behind it
 * @property {boolean | null} warm infravision sees it; null when the file does not say
 * @property {number} blood the color of its blood, a row of the palette table; 0 when the file does not say
 * @property {boolean} bursts a mighty blow may tear it to pieces
 * @property {boolean} helmet a helmet is drawn on its head; a hood hides it
 * @property {boolean} weapons its weapon and shield are drawn; the art of some figures already has them
 * @property {number} ellipse half the width of its circle in pixels; 0 when the file does not say
 * @property {number} space the width of the ground it takes, in cells of the search map; 0 when the file does not say
 */

/** @param {string} text the INI file @returns {AnimationLook} */
export function readAnimationLook(text) {
	const value = (key) =>
		Number.parseInt(
			text.match(new RegExp(`^[ \\t]*${key}[ \\t]*=[ \\t]*(\\d+)`, "im"))?.[1] ?? "",
			10,
		);
	const warm = value("detected_by_infravision");
	return {
		translucent: value("translucent") > 0,
		lightSource: value("light_source") > 0,
		brightest: value("brightest") > 0,
		warm: Number.isNaN(warm) ? null : warm > 0,
		blood: value("color_blood") || 0,
		bursts: value("color_chunks") !== 255,
		helmet: value("equip_helmet") !== 0,
		weapons: !(value("hide_weapons") > 0),
		ellipse: value("ellipse") || 0,
		space: value("personal_space") || 0,
	};
}
