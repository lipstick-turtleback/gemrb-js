// SPDX-License-Identifier: GPL-2.0-or-later
// CHU-97/98: engine reads of `core->` config, dictionary, DisplayMessage and gamedata that went
// through service seams nothing set (Game.cpp:966–969, Actor.cpp:8521, AreaAnimation.cpp:111).
import assert from "node:assert/strict";
import test from "node:test";
import { GFFlags } from "@gemrb-js/formats/core/globals.js";
import { Game } from "../src/core/Game.js";
import { setConfig } from "../src/core/Interface.js";

function npc() {
	return { Selected: 0, setPersistent() {} };
}

test("CHU-97: a RULES_3ED game saving as original refuses NPCs (Game.cpp:966–969)", () => {
	const game = new Game({ hasFeature: (flag) => flag === GFFlags.RULES_3ED });
	setConfig({ SaveAsOriginal: 1 });
	try {
		assert.equal(game.addNPC(npc()), -1, '"iwd2 gimped all this code"');
		assert.equal(game.npcs.length, 0);
		setConfig({ SaveAsOriginal: 0 });
		assert.equal(game.addNPC(npc()), 0, "GemRB's own save format keeps them");
	} finally {
		setConfig(null);
	}
});

test("CHU-97: other games store the NPC whatever the save format", () => {
	const game = new Game({ hasFeature: () => false });
	setConfig({ SaveAsOriginal: 1 });
	try {
		assert.equal(game.addNPC(npc()), 0);
	} finally {
		setConfig(null);
	}
});

// ── CHU-98: actor and map reads of seams nothing set ─────────────────────────

test("CHU-98: AreaAnimation palettes load through the map's gameData (AreaAnimation.cpp:111)", async () => {
	const { AreaMap } = await import("../src/core/Map.js");
	const { AreaAnimation, AreaAnimationFlags } = await import("../src/core/AreaAnimation.js");
	const { TileMap } = await import("../src/core/TileMap.js");
	const asked = [];
	const palette = { name: "PAL" };
	// one BAM cycle, so InitAnimation (AreaAnimation.cpp:51–103) reaches its palette step
	const cycle = { setFrame() {}, mirrorAnimation() {} };
	const factory = { getCycleCount: () => 1, getCycle: () => cycle };
	const map = new AreaMap("AR0001", new TileMap(), {
		useAsLibrary: true,
		getFactoryResource: () => factory,
		gameData: { getPalette: (ref) => (asked.push(ref), palette) },
	});
	const src = new AreaAnimation();
	src.BAM = "ANIM";
	src.PaletteRef = "MYPAL";
	src.flags = AreaAnimationFlags.Palette;
	map.addAnimation(src);
	assert.deepEqual(asked, ["MYPAL"], "gamedata->GetPalette(PaletteRef)");
	assert.equal(map.animations[0].palette, palette);
});

test("CHU-98: an actor leaving its unselectable timer resizes its circle (Scriptable.cpp:171)", async () => {
	const { Actor } = await import("../src/core/Scriptable/Actor.js");
	const actor = new Actor({});
	let resized = 0;
	actor.setCircleSize = () => resized++;
	actor.UnselectableTimer = 1;
	actor.update();
	assert.equal(resized, 1);
});

test("CHU-98: DisplayStringOrVerbalConstant reads core's DisplayMessage (Actor.cpp:3615)", async () => {
	const { Actor } = await import("../src/core/Scriptable/Actor.js");
	const { setDisplayMessage } = await import("../src/core/Interface.js");
	const shown = [];
	const ctx = {
		services: { displayStringCore: (_a, ref) => shown.push(ref) },
		verbalConstant: () => shown.push("verbal"),
	};
	setDisplayMessage({ getStringReference: () => 77 });
	try {
		Actor.prototype.displayStringOrVerbalConstant.call(ctx, "S", 5);
	} finally {
		setDisplayMessage(null);
	}
	assert.deepEqual(shown, [77]);
});

test("CHU-98: the Options circle-feedback level reaches the ground circles (Actor.cpp:8521)", async () => {
	const { Actor } = await import("../src/core/Scriptable/Actor.js");
	const { getDictionary } = await import("../src/core/Interface.js");
	const actor = new Actor({});
	actor.Selected = 1; // selected circles need level >= 2
	const dict = getDictionary();
	const had = dict.has("GUI Feedback Level");
	const prior = dict.get("GUI Feedback Level");
	try {
		dict.set("GUI Feedback Level", 1);
		assert.equal(actor.shouldDrawCircle(), false, "level 1: hover only");
		dict.set("GUI Feedback Level", 2);
		assert.equal(actor.shouldDrawCircle(), true, "level 2: selected creatures too");
	} finally {
		if (had) dict.set("GUI Feedback Level", prior);
		else dict.delete("GUI Feedback Level");
	}
});
