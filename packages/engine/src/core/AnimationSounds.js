// SPDX-License-Identifier: GPL-2.0-or-later
// Port addition: the sounds of a creature, from the INI file of its animation

/**
 * Port addition (rule 25; ANIMSOUND-1): the Enhanced Edition describes every animation in an INI file named after
 * its number, and lists the creature's sounds there (IESDP, ini_anim, section [sounds]). Upstream looks
 * for a 2DA named after the art instead, which many creatures do not have, and others share.
 *
 * @module core/AnimationSounds
 */

import { parseIni } from "../plugins/INIImporter/INIImporter.js";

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
]);
/** Listed as one of several sounds, these are the times when the creature makes none. */
const SILENCE = /^(blank|nosound|\*+)$/i;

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
			.filter(Boolean)
			.map((name) => (SILENCE.test(name) ? "" : name));
		const there = names.filter((name) => !name || exists(name));
		if (names.some(Boolean) && !there.some(Boolean)) continue;
		sounds.set(slot, there);
	}
	return sounds;
}
