// SPDX-License-Identifier: GPL-2.0-or-later
// r2197 — what a real area needs from the engine: the clock behind FindPath's 15 s guard
// (PathFinder.cpp:345,430–442) and the image loader behind Map::SetBackground
// (Map.cpp:3484–3490); and what a real actor needs from it: the handle of a sound it plays,
// whose length spaces the footsteps (Actor.cpp:4707–4714), and the string block of an ambient
// comment (Actor.cpp:3911). Every rule had tests with hand-made services; the booted engine
// supplied none of them, so this runs on the area and actors the engine itself builds.

import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import test from "node:test";
import { Point } from "@gemrb-js/formats/core/Region.js";
import { gameFolder } from "@gemrb-js/test-kit/game-folder";
import { bootEngine } from "../src/boot.js";
import { getAudioDrv } from "../src/core/Interface.js";
import { Verbal } from "../src/core/Scriptable/Actor.js";
import { setVideoDriver } from "../src/core/Video/Video.js";
import { IE } from "../src/index.js";
import { quiet } from "./helpers/boot-item-arena.js";

const path = gameFolder("Baldur's Gate II Enhanced Edition/");

test("an engine-built area and its actors get the services their rules use", {
	skip: process.env.GRB_TEST_EE !== "1" || !existsSync(`${path}chitin.key`),
}, async (t) => {
	const { nodeCompression } = await import("@gemrb-js/platform-node/compression");
	const { NodeFilesystem } = await import("@gemrb-js/platform-node/filesystem");
	let clock = 0;
	let step = 0;
	const eng = await bootEngine({
		filesystem: new NodeFilesystem(path),
		compression: nodeCompression,
		config: { gamePath: path },
		logger: quiet,
		getMilliseconds: () => {
			clock += step;
			return clock;
		},
	});
	await eng.cache.prefetchArea("AR0700");
	const area = eng.game.getMap("AR0700", true);

	await t.test("a search past 15 seconds is abandoned", () => {
		const pc = eng.createPartyMember({ classId: 2, level: 3, name: "WALKER" });
		area.addActor(pc, true);
		pc.setPosition(new Point(2296, 1650), true);
		const goal = new Point(800, 1500);
		assert.ok(area.findPath(pc, goal).length > 0, "the route exists while time stands still");
		step = 16000;
		assert.equal(area.findPath(pc, goal).length, 0, "each clock reading is 16 s later");
		step = 0;
	});

	await t.test("SetBackground finds its picture", () => {
		setVideoDriver({ createSprite: (frame, pixels) => ({ Frame: frame, pixels }) });
		t.after(() => setVideoDriver(null));
		area.setBackground("AJANTISL", 100);
		assert.ok(area.Background, "Map.cpp:3486 — GetResourceHolder<ImageMgr>(bgResRef)");
		assert.ok(area.Background.Frame.w > 0);
		assert.equal(area.BgDuration, 100);
	});

	// The boot's own null driver, with real file lengths; only the starts are counted.
	let started = 0;
	const driver = getAudioDrv();
	const createSource = driver.createPlaybackSource.bind(driver);
	driver.createPlaybackSource = (...args) => {
		started++;
		return createSource(...args);
	};

	await t.test("a footstep waits for the one before it", () => {
		const pc = area.actors.find((actor) => actor.getName() === "WALKER");
		clock = 5000;
		started = 0;
		pc.playWalkSound();
		assert.equal(started, 1, "the first step sounds");
		assert.ok(pc.Timers.nextWalkSound > clock, "Actor.cpp:4714 — thisTime + length");
		for (let i = 0; i < 10; i++) pc.playWalkSound();
		assert.equal(started, 1, "Actor.cpp:4685 — no other step while it sounds");
		clock = pc.Timers.nextWalkSound;
		pc.playWalkSound();
		assert.equal(started, 2);
	});

	await t.test("a townsperson near the listener makes an ambient comment", () => {
		const speaker = area.actors.find((actor) => {
			if (actor.persistent()) return false;
			const strref = actor.getVerbalConstant(Verbal.Existence1, 5);
			return strref !== -1 && actor.services.getStringBlock?.(strref)?.Sound;
		});
		assert.ok(speaker, "Actor.cpp:3911 — a real NPC whose comment has a recording");
		driver.setListenerPosition({ x: speaker.Pos.x, y: speaker.Pos.y, z: 0 });
		started = 0;
		eng.game.gameTime = 1000;
		speaker.Modified[IE.IE_EXISTANCEDELAY] = 0;
		speaker.Timers.nextComment = 900;
		speaker.playExistenceSounds();
		assert.equal(started, 1, "Actor.cpp:3917");
		assert.ok(speaker.Timers.nextComment > 1000, "the next one is scheduled");
	});
});
