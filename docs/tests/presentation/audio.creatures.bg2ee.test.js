// SPDX-License-Identifier: GPL-2.0-or-later
// ANIMSOUND-1 on the retail files: creatures whose 2DA does not exist, or belongs to another creature, have their
// own voices. Docs: docs/engine/mechanics/presentation/audio.md, "Creature sounds".
import assert from "node:assert/strict";
import test from "node:test";
import { fileURLToPath } from "node:url";
import { nodeCompression } from "@gemrb-js/platform-node/compression";
import { NodeFilesystem } from "@gemrb-js/platform-node/filesystem";
import { bootEngine } from "../../../packages/engine/src/boot.js";
import { IE_ANI } from "../../../packages/engine/src/core/CharAnimations.js";
import { Verbal } from "../../../packages/engine/src/core/Scriptable/Actor.js";

test("stock BG2:EE gives each creature the sounds of its animation file", {
	skip: process.env.GRB_TEST_EE === "0" ? "BG2:EE explicitly disabled" : false,
}, async () => {
	const root = fileURLToPath(
		new URL("../../../_blobs_/Baldur's Gate II Enhanced Edition/", import.meta.url),
	);
	const { gameData } = await bootEngine({
		filesystem: new NodeFilesystem(root),
		compression: nodeCompression,
		config: { gamePath: root },
		getMilliseconds: () => 0,
	});
	const voice = (creature, verbal) => {
		const actor = gameData.getCreature(creature);
		const heard = new Set();
		for (let i = 0; i < 80; i++) {
			const sound = { ref: "" };
			actor.getSoundFromFile(sound, verbal);
			heard.add(sound.ref.toLowerCase());
		}
		return [...heard].sort();
	};
	// no table of that name: these were silent
	assert.deepEqual(voice("WOLFWO01", Verbal.Die), ["wwolf09"], "a worg");
	assert.deepEqual(voice("HELLHO01", Verbal.Damage), ["dwolf08"], "a hell hound");
	assert.deepEqual(voice("AMWYVERN", Verbal.Damage), ["wyvsr07", "wyvsr08"], "a wyvern");
	assert.deepEqual(voice("ENDSKE01", Verbal.Die), ["skelt09"], "a skeleton");
	assert.deepEqual(voice("JELLMU", Verbal.Attack0), ["", "mustr03"], "a mustard jelly, at times");
	// the art's table belongs to another creature
	assert.deepEqual(voice("WOLFVA01", Verbal.Die), ["vwolf09"], "a vampiric wolf is no dread wolf");

	// FALLSOUND-1: and the sound of the body on the ground
	const fall = (creature) => gameData.getCreature(creature).getAnimationFile().fall;
	assert.deepEqual(fall("CHARBASE"), ["fal_02b"]);
	assert.deepEqual(fall("BIRD"), [], "a bird makes none");
	assert.equal(
		gameData.getCreature("DRAGRED").getAnimationFile().frames.get("attack:red01"),
		2,
		"SOUNDFRAME-1",
	);

	// STANCESOUND-1: and those of looking around, casting and digging
	const moves = (creature, stance) => {
		const actor = gameData.getCreature(creature);
		const heard = new Set();
		actor.services = Object.create(actor.services, {
			playSound: { value: (ref) => heard.add(ref.toLowerCase()) },
		});
		for (let i = 0; i < 120; i++) {
			actor.setStance(IE_ANI.AWAKE);
			actor.setStance(stance);
		}
		return [...heard].filter(Boolean).sort();
	};
	assert.deepEqual(moves("COW", IE_ANI.HEAD_TURN), ["amb_e42a", "amb_e42b"], "a cow lows");
	assert.deepEqual(moves("ROGTRO01", IE_ANI.HEAD_TURN), ["troll11"]);
	assert.deepEqual(moves("DRAGBLUE", IE_ANI.CAST), ["red03"], "a dragon over its spell");
	// SOUNDNAME-1: the files say black03a, bf_md01, orcbw07
	assert.deepEqual(moves("DRAGBLAC", IE_ANI.CONJURE), ["black03"], "a black dragon");
	assert.deepEqual(voice("DRAGBLAC", Verbal.BattleCry), ["black01", "black02"]);
	assert.deepEqual(voice("SEWARC01", Verbal.Damage), ["orcbw07a", "orcbw07b"]);
	assert.deepEqual(fall("ICMIN01"), ["bf_md01A", "bf_md02A", "bf_md03A"], "a minotaur falls");
	assert.deepEqual(moves("ANKHEG01", IE_ANI.EMERGE), ["ankhg11"]);
	assert.deepEqual(moves("CHARBASE", IE_ANI.HEAD_TURN), [], "people are silent");

	// CIRCLE-1: the same files give the circle in pixels and the size of the ground
	const place = (creature) => {
		const actor = gameData.getCreature(creature);
		return [actor.circleEllipse, actor.circleSize];
	};
	assert.deepEqual(place("CHARBASE"), [16, 2]);
	assert.deepEqual(place("BASILLSU"), [32, 3], "a basilisk is no man");
	assert.deepEqual(place("CARCRA01"), [16, 2]);
	assert.deepEqual(place("DRAGRED"), [72, 7]);
	assert.deepEqual(place("CAT"), [12, 1]);
	assert.deepEqual(place("BIRD"), [0, 0]);
});
