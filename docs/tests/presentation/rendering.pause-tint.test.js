// SPDX-License-Identifier: GPL-2.0-or-later
// Executable checks for docs/engine/mechanics/presentation/rendering.md,
// § "Grey and sepia (pause, Time Stop, dreams)".
//
// Oracle, re-read line by line for this file:
//   Map.cpp:928–932   the EE pause fold: HAS_EE_EFFECTS && DF_FREEZE_SCRIPTS → timestop
//   Map.cpp:966–970   GREY on a timestop, else SEPIA on AF_DREAM, else nothing
//   Map.cpp:977       TMap->DrawOverlays receives that flag
//   Map.cpp:995–997   area animations follow the *folded* timestop
//   Map.cpp:1056–1060 actors follow Game::TimeStoppedFor instead — never the fold
//
// The page's player-visible claim is the asymmetry in those last two spans: a
// pause greys the world but leaves every actor in colour, because only the caster
// and the immune fail TimeStoppedFor. Everything is observed through a real
// AreaMap whose draw steps record the flags they are handed; no host canvas.

import assert from "node:assert/strict";
import test from "node:test";
import {
	DF_FREEZE_SCRIPTS,
	DF_IN_DIALOG,
} from "../../../packages/engine/src/core/GUI/GameControlDefs.js";
import { GFFlags } from "../../../packages/engine/src/core/globals.js";
import { AreaMap } from "../../../packages/engine/src/core/Map.js";
import { Point, Region } from "../../../packages/engine/src/core/Region.js";
import { BlitFlags } from "../../../packages/engine/src/core/Sprite2D.js";

const VIEW = new Region(0, 0, 640, 480);
const fog = { drawFog() {} };
// Map.h:60 — AreaFlags AF_DREAM. Module-private in Map.js, so it is set on the
// instance the way the ARE importer sets it.
const AF_DREAM = 8;

/** AreaMap with the drawing steps replaced by flag recorders. */
class TintArea extends AreaMap {
	constructor(services) {
		super("AR0000", null, services);
		this.overlayFlags = [];
		this.animFlags = [];
		this.actorFlags = [];
		this.queue = [];
		this.tileMap = {
			getMapSize: () => ({ w: 64, h: 64 }),
			XCellCount: 4,
			YCellCount: 4,
		};
		this.exploredBitmap = {};
		this.visibleBitmap = {};
	}
	drawOverlays(_viewport, _rain, flags) {
		this.overlayFlags.push(flags);
	}
	wallsIntersectingRegion() {
		return { first: [], second: [] };
	}
	redrawScreenStencil() {}
	setDrawingStencilForAreaAnimation() {
		return BlitFlags.NONE;
	}
	setDrawingStencilForScriptable() {
		return BlitFlags.NONE;
	}
	drawHighlightables() {}
	isExplored() {
		return true;
	}
	isVisible() {
		return true;
	}
	getNextActor(_q, index) {
		return { q: 0, index: index + 1, actor: this.queue[index] ?? null };
	}
	getNextPile(index) {
		return { index, pile: null };
	}
	getNextScriptedAnimation() {
		return null;
	}
	getNextProjectile() {
		return null;
	}
	getNextSpark() {
		return null;
	}
	getNextAreaAnimation() {
		return { iter: 0, animation: null };
	}
	drawOverheadText() {}
}

function services({
	ee = true,
	dialogueFlags = 0,
	timestop = false,
	timeStoppedFor = () => false,
} = {}) {
	return {
		game: {
			gameTime: 100,
			isTimestopActive: () => timestop,
			timeStoppedFor,
			applyGlobalTint: (tint, flags) => ({ tint, flags }),
			drawWeather() {},
			masterArea: () => false,
		},
		videoDriver: {
			setStencilBuffer() {},
			blitSprite() {},
		},
		gameControl: {
			getDialogueFlags: () => dialogueFlags,
			drawTargetReticles() {},
		},
		hasFeature: (f) => ee && f === GFFlags.HAS_EE_EFFECTS,
	};
}

function actor(name) {
	const flags = [];
	return {
		name,
		Pos: new Point(0, 10),
		Modified: {},
		InternalFlags: 0,
		draws: flags,
		updateDrawingState: () => true,
		getStat: () => 0,
		setInternalFlag() {},
		hibernateIfAble() {},
		draw(_viewport, _baseTint, _tint, blitFlags) {
			this.draws.push(blitFlags);
		},
	};
}

test("a pause greys the world only in an EE game (Map.cpp:929–932, :977)", () => {
	const paused = new TintArea(services({ dialogueFlags: DF_FREEZE_SCRIPTS }));
	paused.drawMap(VIEW, fog, 0);
	assert.deepEqual(paused.overlayFlags, [BlitFlags.GREY]);

	// The same freeze flag in a non-EE game is a pause, not a Time Stop: no tint.
	const classic = new TintArea(services({ ee: false, dialogueFlags: DF_FREEZE_SCRIPTS }));
	classic.drawMap(VIEW, fog, 0);
	assert.deepEqual(classic.overlayFlags, [BlitFlags.NONE]);
});

test("a conversation freezes the scripts but keeps its colours (TALKGREY-1)", () => {
	const talking = new TintArea(services({ dialogueFlags: DF_FREEZE_SCRIPTS | DF_IN_DIALOG }));
	talking.drawMap(VIEW, fog, 0);
	assert.deepEqual(talking.overlayFlags, [BlitFlags.NONE]);
});

test("GREY wins over SEPIA: a Time Stop in a dream area is grey, not sepia (Map.cpp:966–970)", () => {
	const dreamStop = new TintArea(services({ timestop: true }));
	dreamStop.AreaFlags = AF_DREAM;
	dreamStop.drawMap(VIEW, fog, 0);
	assert.deepEqual(dreamStop.overlayFlags, [BlitFlags.GREY]);

	const dream = new TintArea(services());
	dream.AreaFlags = AF_DREAM;
	dream.drawMap(VIEW, fog, 0);
	assert.deepEqual(dream.overlayFlags, [BlitFlags.SEPIA]);

	const plain = new TintArea(services());
	plain.drawMap(VIEW, fog, 0);
	assert.deepEqual(plain.overlayFlags, [BlitFlags.NONE]);
});

test("under a pause every actor keeps its colour, though the world greys (Map.cpp:1056–1060)", () => {
	const party = actor("party");
	const caster = actor("caster");
	const area = new TintArea(
		services({
			dialogueFlags: DF_FREEZE_SCRIPTS,
			// No real Time Stop is active: only a scripted one names actors.
			timeStoppedFor: (a) => a === caster,
		}),
	);
	area.queue = [party, caster];
	area.drawMap(VIEW, fog, 0);

	assert.deepEqual(area.overlayFlags, [BlitFlags.GREY]);
	// Map.cpp:1065 — the actor blit ORs BLENDED and nothing else here.
	assert.deepEqual(party.draws, [BlitFlags.BLENDED]);
	// Only the actor TimeStoppedFor names is grey, the caster is not exempt from
	// the flag itself — the exemption is TimeStoppedFor's answer.
	assert.deepEqual(caster.draws, [BlitFlags.GREY | BlitFlags.BLENDED]);
});

test("area animations follow the folded pause, not TimeStoppedFor (Map.cpp:995–997)", () => {
	const run = (dialogueFlags) => {
		const area = new TintArea(services({ dialogueFlags }));
		const anim = {
			Pos: new Point(10, 10),
			flags: 0,
			getHeight: () => -9999, // ANI_PRI_BACKGROUND, AreaAnimation.h:18
			update() {},
			draw: (_viewport, _tint, flags) => area.animFlags.push(flags),
		};
		let calls = 0;
		area.getNextAreaAnimation = () => {
			calls++;
			return { iter: calls, animation: calls === 1 ? anim : null };
		};
		area.drawMap(VIEW, fog, 0);
		return area.animFlags;
	};

	// The pause fold reaches the animation even though no actor was greyed.
	assert.deepEqual(run(DF_FREEZE_SCRIPTS), [
		BlitFlags.COLOR_MOD | BlitFlags.BLENDED | BlitFlags.GREY,
	]);
	assert.deepEqual(run(0), [BlitFlags.COLOR_MOD | BlitFlags.BLENDED]);
});
