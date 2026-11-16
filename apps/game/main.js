// GemRB.js boot host (docs/engine/boot-plan.md). Mounts a real game folder, boots the
// ported engine through the platform proxies, loads the starting area, and draws it.
// Movies skipped; audio is a no-op proxy for now. Actor BAM sprites are a later render
// step — for now actors are marked at their ARE positions over the area floor.
// SPDX-License-Identifier: GPL-2.0-or-later

import { composeAreaView, parseBam, TYPE_BY_EXT } from "@grb/core";
import { bootEngine, IE } from "@grb/engine";
import { webCompression } from "@grb/platform-web/compression";
import { WebFilesystem } from "@grb/platform-web/filesystem";
import { HttpFilesystem } from "@grb/platform-web/http-filesystem";
import { createInputService } from "@grb/platform-web/input";
import { createTimeService } from "@grb/platform-web/time";
import { createVideoService } from "@grb/platform-web/video";
import {
	bodyLayout,
	bodyPaletteFor,
	cycleForStance,
	drawActorFrame,
	resolveActorBody,
	STANCE,
} from "./sprites.js";

const canvas = document.getElementById("view");
const statusEl = document.getElementById("status");
const emptyEl = document.getElementById("empty");
const video = createVideoService(canvas);
const input = createInputService(canvas);
const time = createTimeService();

const setStatus = (msg) => {
	statusEl.textContent = msg;
};

/** No-op audio proxy (owner: sounds later). Keeps the seam so playback can be wired in. */
const audio = {
	playSound: () => null,
	playMusic: () => null,
	stopMusic: () => {},
	stopSound: () => {},
	setMasterVolume: () => {},
	setMuted: () => {},
};

/** Decoded standing frames cached per actor (the loop redraws them at live positions). */
let spriteCache = new WeakMap();
/** Every decoded ImageBitmap, so a reboot/area-change can close() them (free GPU memory). */
const liveBitmaps = new Set();
/** Drop all sprite data from the previous area/frame batch before loading a new one. */
function cleanupSprites() {
	for (const bmp of liveBitmaps) bmp.close();
	liveBitmaps.clear();
	spriteCache = new WeakMap();
}

/** Resolve + decode an actor's standing BAM frame once; null keeps the marker fallback. */
async function actorFrame(eng, actor) {
	if (spriteCache.has(actor)) return spriteCache.get(actor);
	let frame = null;
	const animId = actor.BaseStats?.[IE.IE_ANIMATION_ID] ?? 0;
	const body = await resolveActorBody(eng.scheduler, { animId, colors: actor.colors });
	if (body) {
		const bytes = await eng.scheduler.getBytes(body.resRef, TYPE_BY_EXT.bam).catch(() => null);
		if (bytes) {
			try {
				const bam = await parseBam({ name: body.resRef, bytes }, { compression: webCompression });
				const fb = cycleForStance(
					bam,
					STANCE.READY,
					actor.Orientation ?? 0,
					bodyLayout(bam.cycles.length),
				);
				if (fb) {
					const palette = await bodyPaletteFor(eng.scheduler, body.row, actor.colors);
					const d = bam.decodeFrame(fb.cycle.firstFrame, palette);
					// ImageData needs a Uint8ClampedArray; decodeFrame returns a Uint8Array.
					const rgba = new Uint8ClampedArray(d.rgba.buffer, d.rgba.byteOffset, d.rgba.length);
					const image = await createImageBitmap(new ImageData(rgba, d.w, d.h));
					liveBitmaps.add(image);
					frame = { image, x: d.x, y: d.y };
				}
			} catch {
				/* decode/palette failure — keep the marker */
			}
		}
	}
	spriteCache.set(actor, frame);
	return frame;
}

/** Pre-decode every actor's standing frame once so the per-frame viewport draw is sync. */
async function prefetchActorFrames(eng, map) {
	let drawn = 0;
	for (const actor of map.actors) {
		if (await actorFrame(eng, actor)) drawn++;
	}
	return drawn;
}

async function boot(filesystem, label) {
	setStatus(`booting ${label}…`);
	cleanupSprites(); // free the previous area's decoded frames before loading a new one
	const eng = await bootEngine({
		filesystem,
		compression: webCompression,
		config: {},
		video,
		audio,
		input,
		time,
	});
	const params = new URLSearchParams(location.search);
	// Starting area comes from startare.2da (Game.cpp:425 LoadTable("startare")), not a
	// hardcoded ref; ?area= overrides it for debugging. BG2 demo START_AREA is AR0602.
	const startTable = eng.cache.peekTable("STARTARE");
	const startArea = startTable?.getRow("START_AREA")?.[0] ?? "AR0602";
	const areaName = (params.get("area") || startArea).toUpperCase();
	setStatus(`loading ${areaName}…`);

	// Area floor (ARE -> WED -> TIS) + searchmap through the core pipeline.
	const area = await composeAreaView({ scheduler: eng.scheduler, name: areaName });
	eng.cache.setSearchmap(areaName, area.searchmap);
	await eng.cache.prefetchArea(areaName);
	// change=true enters the area: sets Game.currentArea/mapIndex (GemRB LoadMap).
	const map = eng.game.getMap(areaName, true);
	if (!map) throw new Error(`area ${areaName} not found`);
	map.initActors();

	// --- Viewport rendering (GemRB GameControl::DrawSelf -> Map::DrawMap(viewport)) ---
	// The composed floor is an offscreen source; the visible canvas IS the viewport. Each
	// frame blits only the visible source rect at the camera origin + zoom (TileMap.
	// DrawOverlays(viewport) culls to the viewport), and actors draw at Pos - viewport.
	// origin (rendering-order.md), culled to the visible region. No full-map redraw.
	const floorCanvas = document.createElement("canvas");
	floorCanvas.width = area.canvas.width;
	floorCanvas.height = area.canvas.height;
	floorCanvas
		.getContext("2d")
		.putImageData(
			new ImageData(
				new Uint8ClampedArray(
					area.canvas.data.buffer,
					area.canvas.data.byteOffset,
					area.canvas.data.length,
				),
				area.canvas.width,
				area.canvas.height,
			),
			0,
			0,
		);
	const ctx = canvas.getContext("2d");
	const stage = document.getElementById("stage");
	const sizeCanvas = () => {
		canvas.width = stage.clientWidth;
		canvas.height = stage.clientHeight;
	};
	sizeCanvas();

	// Initial character location from startare.2da (START_XPOS/START_YPOS); the camera
	// centers on it (GameControl.cpp:425 vpVector = star->Pos - viewport.origin - frame/2).
	const startX = Number.parseInt(startTable?.getRow("START_XPOS")?.[0] ?? "0", 10);
	const startY = Number.parseInt(startTable?.getRow("START_YPOS")?.[0] ?? "0", 10);
	const startPos = {
		x: startX || area.canvas.width / 2,
		y: startY || area.canvas.height / 2,
	};
	const view = { x: 0, y: 0, zoom: 1 };
	const clampView = () => {
		const sw = canvas.width / view.zoom;
		const sh = canvas.height / view.zoom;
		view.x =
			area.canvas.width <= sw
				? (area.canvas.width - sw) / 2
				: Math.max(0, Math.min(view.x, area.canvas.width - sw));
		view.y =
			area.canvas.height <= sh
				? (area.canvas.height - sh) / 2
				: Math.max(0, Math.min(view.y, area.canvas.height - sh));
	};
	const centerOn = (p) => {
		view.x = p.x - canvas.width / (2 * view.zoom);
		view.y = p.y - canvas.height / (2 * view.zoom);
		clampView();
	};
	centerOn(startPos);

	const sprites = await prefetchActorFrames(eng, map);

	// Click-to-select + click-to-move (demo control until a real party/GAM loads): click a
	// creature to select it — it becomes the controllable "party member" so the movement
	// loop (Map.updateScripts requires one) runs — then click the floor to walk it there.
	let selected = null;
	const select = (actor) => {
		if (selected) {
			selected.InParty = false;
			selected.Selected = false;
		}
		selected = actor;
		if (selected) {
			selected.InParty = true;
			selected.Selected = true;
		}
	};

	// One viewport frame: floor source-rect blit + culled actors under the camera transform.
	const drawWorld = () => {
		const sw = canvas.width / view.zoom;
		const sh = canvas.height / view.zoom;
		ctx.setTransform(1, 0, 0, 1, 0, 0);
		// Clear the whole viewport first so no previous-frame pixel survives (the floor
		// blit may not cover every dest pixel when zoomed out past the map edge / resized).
		ctx.fillStyle = "#101014";
		ctx.fillRect(0, 0, canvas.width, canvas.height);
		ctx.imageSmoothingEnabled = false;
		ctx.drawImage(floorCanvas, view.x, view.y, sw, sh, 0, 0, canvas.width, canvas.height);
		ctx.setTransform(view.zoom, 0, 0, view.zoom, -view.x * view.zoom, -view.y * view.zoom);
		for (const actor of map.actors) {
			if (!actor.Pos) continue;
			if (
				actor.Pos.x < view.x - 64 ||
				actor.Pos.x > view.x + sw + 64 ||
				actor.Pos.y < view.y - 64 ||
				actor.Pos.y > view.y + sh + 64
			)
				continue;
			const frame = spriteCache.get(actor);
			if (frame) {
				drawActorFrame(ctx, frame, actor.Pos, false);
			} else {
				ctx.fillStyle = "#ff5050";
				ctx.beginPath();
				ctx.arc(actor.Pos.x, actor.Pos.y, 6, 0, Math.PI * 2);
				ctx.fill();
			}
		}
		if (selected?.Pos) {
			ctx.strokeStyle = "#40ff40";
			ctx.lineWidth = 2 / view.zoom;
			ctx.beginPath();
			ctx.ellipse(selected.Pos.x, selected.Pos.y + 4, 20, 10, 0, 0, Math.PI * 2);
			ctx.stroke();
		}
		ctx.setTransform(1, 0, 0, 1, 0, 0);
	};
	drawWorld();

	emptyEl.style.display = "none";
	setStatus(
		`${areaName}: ${map.actors.length} actors (${sprites} sprites) · start (${startPos.x},${startPos.y}) · click a creature, then the floor · wheel zoom / right-drag pan`,
	);
	window.__grbBoot = eng; // debug handle
	window.__grbView = view; // debug handle

	const toWorld = (ev) => {
		const rect = canvas.getBoundingClientRect();
		const sx = (ev.clientX - rect.left) * (canvas.width / rect.width);
		const sy = (ev.clientY - rect.top) * (canvas.height / rect.height);
		return { x: view.x + sx / view.zoom, y: view.y + sy / view.zoom };
	};

	canvas.addEventListener("click", (ev) => {
		const { x, y } = toWorld(ev);
		let nearest = null;
		let best = 32 * 32;
		for (const a of map.actors) {
			const dx = a.Pos.x - x;
			const dy = a.Pos.y - y;
			const d2 = dx * dx + dy * dy;
			if (d2 < best) {
				best = d2;
				nearest = a;
			}
		}
		if (nearest) select(nearest);
		else if (selected) selected.walkTo({ x: Math.round(x), y: Math.round(y) });
	});

	// Wheel zoom centered on the cursor (keep the world point under the pointer fixed).
	canvas.addEventListener(
		"wheel",
		(ev) => {
			ev.preventDefault();
			const anchor = toWorld(ev);
			view.zoom = Math.max(0.25, Math.min(4, view.zoom * (ev.deltaY < 0 ? 1.1 : 1 / 1.1)));
			const rect = canvas.getBoundingClientRect();
			const sx = (ev.clientX - rect.left) * (canvas.width / rect.width);
			const sy = (ev.clientY - rect.top) * (canvas.height / rect.height);
			view.x = anchor.x - sx / view.zoom;
			view.y = anchor.y - sy / view.zoom;
			clampView();
		},
		{ passive: false },
	);

	// Right-drag pan + arrow-key scroll (GemRB edge/keyboard scrolling), clamped to the map.
	let panning = null;
	canvas.addEventListener("mousedown", (ev) => {
		if (ev.button === 2) panning = { x: ev.clientX, y: ev.clientY };
	});
	window.addEventListener("mousemove", (ev) => {
		if (!panning) return;
		view.x -= (ev.clientX - panning.x) / view.zoom;
		view.y -= (ev.clientY - panning.y) / view.zoom;
		panning = { x: ev.clientX, y: ev.clientY };
		clampView();
	});
	window.addEventListener("mouseup", () => {
		panning = null;
	});
	canvas.addEventListener("contextmenu", (ev) => ev.preventDefault());
	window.addEventListener("keydown", (ev) => {
		const step = 80 / view.zoom;
		if (ev.key === "ArrowLeft") view.x -= step;
		else if (ev.key === "ArrowRight") view.x += step;
		else if (ev.key === "ArrowUp") view.y -= step;
		else if (ev.key === "ArrowDown") view.y += step;
		else return;
		ev.preventDefault();
		clampView();
	});
	window.addEventListener("resize", () => {
		sizeCanvas();
		clampView();
	});

	// Tick + render loop: game logic at 15 Hz (GemRB default), viewport redraw every frame.
	let last = 0;
	let acc = 0;
	const TICK_MS = 1000 / 15;
	function frame(t) {
		requestAnimationFrame(frame);
		if (!last) last = t;
		acc += t - last;
		last = t;
		while (acc >= TICK_MS) {
			acc -= TICK_MS;
			// Game.updateScripts bumps Ticks (Scriptable.update), drains pathfinder results,
			// runs map scripts + actor movement (DoStep), then syncs the pathfinder.
			eng.game.updateScripts();
			eng.game.advanceTime(1);
		}
		drawWorld();
	}
	requestAnimationFrame(frame);
}

document.getElementById("pick").addEventListener("click", async () => {
	if (!("showDirectoryPicker" in window)) {
		setStatus("File System Access unavailable — use ?game=<url>");
		return;
	}
	try {
		const dir = await window.showDirectoryPicker();
		await boot(new WebFilesystem(dir), dir.name);
	} catch (err) {
		if (err?.name !== "AbortError") setStatus(`boot failed: ${err.message}`);
	}
});

const gameUrl = new URLSearchParams(location.search).get("game");
if (gameUrl) {
	boot(new HttpFilesystem(gameUrl), gameUrl).catch((err) =>
		setStatus(`boot failed: ${err.message}`),
	);
}

// Dev live-reload: scripts/server.mjs pushes an SSE "change" after each esbuild rebuild.
if (typeof __GRB_DEV__ !== "undefined" && __GRB_DEV__) {
	const es = new EventSource("/esbuild");
	es.addEventListener("change", () => location.reload());
}
