// SPDX-License-Identifier: GPL-2.0-or-later
// What the INI file of an animation says: sounds (ANIMSOUND-1), steps (FOOTSTEP-1), looks (ANIMLOOK-1).

import assert from "node:assert/strict";
import test from "node:test";
import { AudioPreset, SFXChannel } from "@gemrb-js/formats/core/Audio/AudioSettings.js";
import { GFFlags } from "@gemrb-js/formats/core/globals.js";
import { BlitFlags } from "@gemrb-js/formats/core/Sprite2D.js";
import { MemoryStream } from "@gemrb-js/formats/core/Streams/MemoryStream.js";
import { IE } from "@gemrb-js/formats/includes/ie_stats.js";
import { SClassID } from "@gemrb-js/formats/includes/SClassID.js";
import {
	readAnimationLook,
	readAnimationSounds,
	readFall,
	readFootsteps,
	readSoundFrames,
} from "../src/core/AnimationFile.js";
import { AudioPlayback } from "../src/core/Audio/Playback.js";
import { CharAnimations, IE_ANI } from "../src/core/CharAnimations.js";
import { GameData } from "../src/core/GameData.js";
import { getAudioDrv, setAudioDriver } from "../src/core/Interface.js";
import { Actor, Verbal } from "../src/core/Scriptable/Actor.js";
import { Selectable } from "../src/core/Scriptable/Selectable.js";
import { Color, Point, Region } from "../src/index.js";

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
			gameData.getAnimationFile(0xa000).sounds.get("attack_slash"),
			["wyv05"],
			`${again}`,
		);
	assert.equal(gameData.getAnimationFile(0x7b01), null, "no such file");
	assert.equal(gameData.getAnimationFile(0x101), null, "one that cannot be read");
	assert.equal(gameData.getAnimationFile(0x101), null);
	assert.deepEqual(asked, ["A000", "0101"]);
	assert.equal(gameData.animationFiles.size, 3, "one entry for each animation");
});

/** A wyvern whose 2DA answers with the name of the row's number. */
function wyvern({ features = [], stance = IE_ANI.ATTACK_SLASH, steps = undefined } = {}) {
	const played = [];
	const sounds = readAnimationSounds(WYVERN.replace(",blank", ""), (ref) => HAVE.includes(ref));
	const a = new Actor({
		hasFeature: (flag) => features.includes(flag),
		playSound: (ref) => played.push(ref),
		gameData: {
			getAnimationFile: (id) => (id === 0xa000 ? { sounds, steps } : null),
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

test("FOOTSTEP-1: the file names the steps, their variants and their rhythm", () => {
	const have = ["WAL_30", "WAL_30A", "WAL_30B", "WAL_30D"];
	const read = (...lines) =>
		readFootsteps(["[sounds]", ...lines].join("\r\n"), (ref) => have.includes(ref));
	assert.deepEqual(read("walk_sound=WAL_30", "sound_freq=8"), {
		sound: "WAL_30",
		count: 3,
		ticks: 8,
	});
	assert.deepEqual(
		read("walk_sound=*", "sound_freq=9"),
		{ sound: "", count: 0, ticks: 9 },
		"a ghost",
	);
	assert.deepEqual(read("walk_sound=-"), { sound: "", count: 0, ticks: 0 });
	const byGround = { sound: null, count: 0, ticks: 5 };
	assert.deepEqual(read("walk_sound=", "sound_freq=5"), byGround, "empty: the avatar table tells");
	assert.deepEqual(read("walk_sound=GONE", "sound_freq=5"), byGround);
	assert.equal(read("sound_freq=-1").ticks, 0);
});

test("FOOTSTEP-1: a walker steps in that rhythm, with those sounds, and a ghost makes none", () => {
	const walk = (steps, ticks) => {
		const { a, played } = wyvern({ steps });
		let time = 0;
		Object.assign(a.services, {
			getMilliseconds: () => time,
			roll: () => 0,
			defaultTicksPerSec: 15,
			playSound: (ref) => {
				played.push(ref);
				return { getLengthMs: () => 690 };
			},
		});
		a.getAnims = () => ({ getWalkSoundCount: () => 4, getWalkSound: () => "WAL_09" });
		for (let tick = 0; tick < ticks; tick++) {
			a.playWalkSound();
			time += 1000 / 15;
		}
		return played;
	};
	assert.deepEqual(
		walk({ sound: null, count: 0, ticks: 5 }, 15),
		Array(3).fill("WAL_09"),
		"every fifth tick",
	);
	assert.deepEqual(walk({ sound: "WAL_30", count: 4, ticks: 8 }, 16), Array(2).fill("WAL_30"));
	assert.deepEqual(walk({ sound: "", count: 0, ticks: 9 }, 30), []);
	assert.equal(
		walk({ sound: null, count: 0, ticks: 0 }, 22).length,
		2,
		"no rhythm: upstream's, the sound's length",
	);
});

test("FOOTSTEP-1: steps leave the last channels to blows and spells", (t) => {
	const before = getAudioDrv();
	t.after(() => setAudioDriver(before));
	let free = 32;
	setAudioDriver({
		getFreeChannels: () => free,
		createPlaybackSource: () => ({ enqueue() {}, hasFinishedPlaying: () => true }),
		loadSound: () => ({ disposable: () => true }),
	});
	const playback = new AudioPlayback([], { loadSoundResource: () => ({ getLengthMs: () => 10 }) });
	const play = (channel) =>
		Boolean(playback.playAt("WAL_04", AudioPreset.SPATIAL, channel, { x: 0, y: 0 }));
	assert.equal(play(SFXChannel.WALK_CHAR), true);
	free = 31;
	assert.equal(play(SFXChannel.WALK_CHAR), false);
	assert.equal(play(SFXChannel.WALK_MONSTER), false);
	assert.equal(play(SFXChannel.SWINGS), true);
});

test("ANIMLOOK-1: the file tells how a creature is drawn, bleeds and bursts", () => {
	const plain = {
		translucent: false,
		lightSource: false,
		brightest: false,
		warm: null,
		blood: 0,
		bursts: true,
		helmet: true,
		weapons: true,
		ellipse: 0,
		space: 0,
	};
	assert.deepEqual(readAnimationLook("[general]"), plain);
	const jelly = ["[general]", "color_blood=51", "color_chunks=255", "[monster]", "translucent=1"];
	assert.deepEqual(readAnimationLook([...jelly, "detected_by_infravision=0"].join("\r\n")), {
		...plain,
		translucent: true,
		warm: false,
		blood: 51,
		bursts: false,
	});
	const mist = readAnimationLook(
		"light_source=1\nbrightest=1\ndetected_by_infravision=1\ntranslucent=0",
	);
	assert.deepEqual(mist, { ...plain, lightSource: true, brightest: true, warm: true });
});

/** A creature with these looks; `draw` tells the color and the flags its picture is drawn with. */
function seen(look, translucency = 0) {
	const a = new Actor({ gameData: { getAnimationFile: () => ({ look }) } });
	a.Pos = new Point(100, 200);
	a.Modified[IE.IE_TRANSLUCENT] = translucency;
	a.currentStance = { anim: [{}], shadow: [] };
	a.drawingRegion = () => new Region(0, 0, 500, 500);
	a.shouldDrawCircle = () => false;
	const drawn = [];
	a.drawActorSprite = (_at, flags, _parts, tint) => drawn.push([tint.r, tint.a, flags]);
	a.draw(new Region(0, 0, 800, 600), new Color(90, 90, 90, 255), new Color(90, 90, 90, 255), 0);
	return { a, drawn: drawn.at(-1) };
}

test("ANIMLOOK-1: air is half seen through, fire keeps its light, and mist adds its own", () => {
	assert.deepEqual(seen({}).drawn, [90, 255, 0]);
	assert.deepEqual(seen({ translucent: true }).drawn, [90, 128, 0]);
	assert.deepEqual(
		seen({ translucent: true }, 200).drawn,
		[90, 55, 0],
		"the creature's own value wins",
	);
	assert.deepEqual(seen({ lightSource: true }).drawn, [255, 255, 0]);
	assert.deepEqual(seen({ brightest: true }).drawn, [90, 255, BlitFlags.ONE_MINUS_DST]);
});

test("ANIMLOOK-1: warmth comes from the file, and from the avatar table where it does not say", () => {
	const warm = (look, flags) => {
		const { a } = seen(look);
		a.getAnims = () => ({ getFlags: () => flags });
		return a.hasBodyHeat();
	};
	assert.deepEqual([warm({ warm: false }, 0), warm({ warm: true }, 1)], [false, true]);
	assert.deepEqual([warm({ warm: null }, 0), warm({ warm: null }, 1)], [true, false]);
});

test("CIRCLE-1: the file gives a creature its circle and its ground", () => {
	const anims = (table, look) => {
		const a = new CharAnimations({});
		a.AvatarTable = [{ CircleSize: table }];
		a.AvatarsRowNum = 0;
		a.setSpace(look);
		return a;
	};
	const size = (table, look) => anims(table, look).getCircleSize();
	assert.equal(size(2, { ellipse: 32, space: 5 }), 3, "a basilisk");
	assert.equal(size(3, { ellipse: 16, space: 3 }), 2, "a carrion crawler");
	assert.equal(size(3, { ellipse: 24, space: 4 }), 3, "no size takes four cells");
	assert.equal(size(0, { ellipse: 12, space: 3 }), 0, "a bird stays one");
	assert.equal(size(1, { ellipse: 12, space: 3 }), 1);
	assert.equal(size(2, undefined), 2);

	const boxes = [];
	const s = new Selectable(0);
	s.services = { videoDriver: { drawEllipse: (box) => boxes.push([box.w, box.h]) } };
	s.Pos = new Point(100, 100);
	s.isPC = () => false;
	const { ellipse } = anims(2, { ellipse: 24, space: 3 });
	const white = new Color(255, 255, 255, 255);
	s.setCircle(2, 1, white, null, null, ellipse);
	s.drawCircle(new Point(0, 0));
	s.setCircle(2, 1, white);
	s.drawCircle(new Point(0, 0));
	assert.deepEqual(
		boxes,
		[
			[48, 36],
			[32, 24],
		],
		"24 pixels to each side, not 16",
	);
});

test("SOUNDFRAME-1, FALLSOUND-1: the file names the sounds of a fall, and the picture for each late sound", () => {
	const text =
		"[sounds]\r\nattack=red01,blank\r\nattack_frame=2,0\r\nfall=bf_md01a, BF_MD02A,blank\r\nfall_frame=8, 9,9";
	assert.deepEqual(
		[...readSoundFrames(text, () => true)].filter(([name]) => !name.endsWith("blank")),
		[
			["attack:red01", 2],
			["fall:bf_md01a", 8],
			["fall:bf_md02a", 9],
		],
	);
	assert.deepEqual(
		readFall(text, (ref) => ref === "BF_MD02A"),
		["BF_MD02A"],
	);
	for (const none of ["fall=blank\nfall_frame=0", "fall=\nfall_frame=0", "die=x"]) {
		assert.deepEqual(
			readFall(none, () => true),
			[],
		);
		assert.equal(readSoundFrames(none, () => true).size, 0);
	}
});

/** A wyvern of that many pictures a movement, whose sounds wait for a picture. */
function mover({ pictures = 8, fall = [], frames = {}, stance = IE_ANI.AWAKE }) {
	const { a, played } = wyvern();
	const animation = { at: -1, getFrameCount: () => pictures };
	animation.getCurrentFrameIndex = () => animation.at;
	animation.nextFrame = () => {
		animation.at = Math.min(animation.at + 1, pictures - 1);
	};
	const change = (next) => {
		stance = next;
		animation.at = -1;
	};
	a.getStance = () => stance;
	a.setStance = change;
	a.getAnims = () => ({
		ResRefBase: "MWYV",
		getAnimation: () => [animation],
		getTotalPartCount: () => 1,
	});
	a.immobile = () => false;
	const file = a.getAnimationFile();
	a.getAnimationFile = () => ({ ...file, fall, frames: new Map(Object.entries(frames)) });
	/** The pictures, counted from now, that came with this sound. */
	const heard = (sound) => {
		const when = [];
		for (let i = 0; i < 12; i++) {
			const before = played.length;
			a.advanceAnimations();
			if (played.slice(before).includes(sound)) when.push(i);
		}
		return when;
	};
	return { a, played, change, heard };
}

test("FALLSOUND-1: a dying creature hits the ground with a sound, once and at that picture", () => {
	const dying = (frame, pictures) => {
		const { a, played, heard } = mover({
			pictures,
			fall: ["thud"],
			frames: { "fall:thud": frame },
		});
		a.advanceAnimations();
		assert.deepEqual(played, [], "nothing while it stands");
		a.die(null);
		return [played.includes("thud"), heard("thud")];
	};
	assert.deepEqual(dying(0, 8), [true, []], "at once");
	assert.deepEqual(dying(5, 8), [false, [5]]);
	assert.deepEqual(dying(17, 8), [false, [7]], "with the last picture when the fall is shorter");
});

test("SOUNDFRAME-1: an attack sounds at its picture, and not when it was broken off", () => {
	const strike = () => {
		const m = mover({ stance: IE_ANI.ATTACK_SLASH, frames: { "attack_slash:wyv05": 2 } });
		m.a.playSwingSound({ itemtype: 0 });
		assert.equal(m.played.includes("wyv05"), false);
		return m;
	};
	assert.deepEqual(strike().heard("wyv05"), [2]);
	const broken = strike();
	broken.a.advanceAnimations();
	broken.change(IE_ANI.READY);
	assert.deepEqual(broken.heard("wyv05"), []);
});

test("HOOD-1: a helmet is not drawn over a hood", () => {
	assert.equal(readAnimationLook("equip_helmet=0").helmet, false);
	assert.equal(readAnimationLook("equip_helmet=1").helmet, true);
	const anims = new CharAnimations({});
	const hooded = (look) => {
		anims.setSpace(look);
		return anims.hooded;
	};
	assert.deepEqual([{ helmet: false }, { helmet: true }, undefined].map(hooded), [
		true,
		false,
		false,
	]);
});

test("HIDEWEAPON-1: no weapon is drawn on a figure whose art has it", () => {
	assert.equal(readAnimationLook("hide_weapons=1").weapons, false);
	assert.equal(readAnimationLook("resref=MSKL").weapons, true);
	const anims = new CharAnimations({});
	const armed = (look) => {
		anims.setSpace(look);
		return anims.armed;
	};
	assert.deepEqual([{ weapons: false }, { weapons: true }, undefined].map(armed), [
		true,
		false,
		false,
	]);
});

test("STANCESOUND-1: a creature that looks around, casts or digs makes the sound of that movement", () => {
	const text =
		"[general]\ncast_frame=4\n[sounds]\nhead_turn=moo\ncast=roar\ncast_frame=3\nconjure=\nhide=blank\n";
	assert.equal(
		readSoundFrames(text, () => true).get("cast:roar"),
		3,
		"the first cast_frame is no sound's",
	);
	const { a, played } = wyvern();
	delete a.getStance;
	const file = { sounds: readAnimationSounds(text, () => true), frames: new Map() };
	a.getAnimationFile = () => file;
	const take = (...stances) => {
		played.length = 0;
		for (const stance of stances) a.setStance(stance);
		return played.filter(Boolean);
	};
	assert.deepEqual(take(IE_ANI.HEAD_TURN), ["moo"]);
	assert.deepEqual(take(IE_ANI.HEAD_TURN), [], "once for each movement");
	assert.deepEqual(take(IE_ANI.AWAKE, IE_ANI.HEAD_TURN), ["moo"]);
	assert.deepEqual(take(IE_ANI.CAST, IE_ANI.CONJURE), ["roar", "TABLE6"], "the 2DA has the rest");
	assert.deepEqual(take(IE_ANI.HIDE, IE_ANI.EMERGE), ["TABLE28"], "blank is silence");
	a.Modified[IE.IE_STATE_ID] = IE.STATE_SLEEP;
	assert.deepEqual(take(IE_ANI.HEAD_TURN), [], "asleep");
});

test("SOUNDNAME-1: a name with a variant letter too many or too few still finds its files", () => {
	const have = ["black01", "bf_md01A", "bf_md01B", "red01a"];
	const exists = (ref) => have.includes(ref);
	const text =
		"[sounds]\nattack=black01a,blank\nattack_frame=2,0\ndie=gone1a\ndamage=red01a\nfall=bf_md01,bf_md02\nfall_frame=8,9";
	const sounds = readAnimationSounds(text, exists);
	assert.deepEqual(sounds.get("attack"), ["black01", ""]);
	assert.deepEqual(sounds.get("damage"), ["red01a"], "a right name stays");
	assert.equal(sounds.has("die"), false, "the 2DA has to tell");
	assert.deepEqual(readFall(text, exists), ["bf_md01A", "bf_md01B"]);
	assert.deepEqual(
		[...readSoundFrames(text, exists)],
		[
			["attack:black01", 2],
			["fall:bf_md01a", 8],
			["fall:bf_md01b", 8],
		],
	);
});
