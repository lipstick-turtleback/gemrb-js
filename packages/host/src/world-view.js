// SPDX-License-Identifier: GPL-2.0-or-later
import {
	BufferFormat,
	getFogRenderer,
	IE,
	LOG_LEVEL,
	MapDebugFlags,
	mainLogger,
	Region,
	setVideoDriver,
} from "@gemrb-js/engine";

const BLACK = { r: 0, g: 0, b: 0, a: 255 };

/**
 * Draws a game: the world, scaled as the player looks at it, and the windows over it. The engine draws all of
 * it. Upstream the world is drawn inside gameWin; here it goes into a buffer of its own, as large as the part of
 * the world that is seen, which lies at the bottom of the stack when SwapBuffers puts the picture together
 * (Interface.cpp:1062–1067, SDL20Video.cpp:295–315).
 * @param {object} eng boot result
 * @param {object} video the engine's video driver
 * @param {{ frame: {w: number, h: number}, markAll?: () => boolean, noFog?: boolean }} options
 *   `markAll` rings every living creature as if the pointer were on it
 */
export function createWorldView(eng, video, { frame, markAll = () => false, noFog = false }) {
	const gc = eng.control;
	const whole = new Region(0, 0, frame.w, frame.h);
	const buffers = { world: null, scene: null };
	setVideoDriver(video); // Interface.cpp:1087
	if (!getFogRenderer()?.fogSprites?.length)
		mainLogger.warning("Video", "The game has no FOGOWAR: its fog gets hard edges");

	function buffer(name, w, h) {
		const size = buffers[name]?.size();
		if (size?.w === w && size.h === h) return buffers[name];
		if (buffers[name]) video.destroyBuffer(buffers[name]);
		buffers[name] = video.createBuffer(new Region(0, 0, w, h), BufferFormat.DISPLAY);
		return buffers[name];
	}

	/** GameControl::DrawSelf (GameControl.cpp:577–623): outlines, the map with its fog, arrows, texts. */
	function drawSelf(part) {
		if (!noFog) return gc.drawSelf(video, part, part);
		const flags = gc.mapDebugFlags;
		gc.mapDebugFlags = () =>
			flags.call(gc) | MapDebugFlags.SHOW_FOG_UNEXPLORED | MapDebugFlags.SHOW_FOG_INVISIBLE;
		try {
			gc.drawSelf(video, part, part);
		} finally {
			gc.mapDebugFlags = flags;
		}
	}

	/** Selectable::SetOver is the engine's: the actor under the pointer, and those in the selection rectangle. */
	function mark(actors) {
		const under = gc.getLastActor();
		const all = markAll();
		for (const actor of actors)
			actor.Over =
				actor === under ||
				gc.highlighted.includes(actor) ||
				(all && !(actor.getStat(IE.IE_STATE_ID) & IE.STATE_DEAD));
	}

	return {
		/**
		 * @param {object | null} map the place, or null once the game has ended and only windows are left
		 * @param {() => void} drawWindows puts the windows over the world
		 * @returns {{ begun: number, painted: number, scaled: number } | null} when each part was done
		 */
		draw(map, drawWindows) {
			const begun = performance.now();
			// GameControl::WillDraw (GameControl.cpp:406–463): cursor, scrolling, the selection rectangle
			if (map && eng.game.getCurrentArea() === map) gc.willDraw();
			const { viewport } = gc;
			const zoom = 100 / gc.getScalePercent();
			const at = { x: Math.floor(viewport.x), y: Math.floor(viewport.y) };
			const w = Math.ceil(frame.w / zoom) + 1;
			const h = Math.ceil(frame.h / zoom) + 1;
			const world = buffer("world", w, h);
			const scene = buffer("scene", frame.w, frame.h);
			if (!world || !scene) {
				mainLogger.once("world-buffers", LOG_LEVEL.ERROR, "Video", "No buffers for the world");
				return null;
			}
			// Video.cpp:99–114 keeps the scene as the base when the world is popped
			video.pushDrawingBuffer(scene);
			video.pushDrawingBuffer(world);
			const part = new Region(0, 0, w, h);
			video.drawRect(part, BLACK, true);
			video.setScreenClip(part);
			// GameControl draws what its own viewport says (GameControl.cpp:101, 592)
			Object.assign(viewport, at, { w, h });
			if (map) {
				mark(map.actors);
				drawSelf(part);
			}
			video.setScreenClip(null);
			video.popDrawingBuffer();
			const painted = performance.now();
			video.drawRect(whole, BLACK, true);
			// SDL20Video.cpp:444–453
			video.blitVideoBufferScaled(
				world,
				part,
				new Region((at.x - viewport.x) * zoom, (at.y - viewport.y) * zoom, w * zoom, h * zoom),
			);
			const scaled = performance.now();
			// The windows are never scaled: a pixel of theirs is a pixel of the frame. The manager darkens the
			// world under a modal window itself (WindowManager.cpp:694–705).
			drawWindows();
			video.swapBuffers();
			return { begun, painted, scaled };
		},
		/**
		 * WindowManager::GetScreenshotPreview (WindowManager.cpp:757–762): the picture of a save, a fifth as large, without
		 * the windows around the world. Before those are there, the frame itself; it is counted in pixels of the frame, also
		 * on a finer canvas (AUTOSAVEPIC-1).
		 */
		preview() {
			const manager = eng.guiHooks.windowManager;
			if (manager?.gameWin) return manager.getScreenshotPreview(video);
			const shot = video.getScreenshot(whole);
			if (!shot) throw new Error("GetScreenshot is unavailable on this video driver");
			return video.spriteScaleDown(shot, 5);
		},
		close() {
			for (const name of Object.keys(buffers)) {
				if (buffers[name]) video.destroyBuffer(buffers[name]);
				buffers[name] = null;
			}
		},
	};
}
