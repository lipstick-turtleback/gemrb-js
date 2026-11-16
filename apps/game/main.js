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
const spriteCache = new WeakMap();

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
					frame = {
						image: await createImageBitmap(new ImageData(d.rgba, d.w, d.h)),
						x: d.x,
						y: d.y,
					};
				}
			} catch {
				/* decode/palette failure — keep the marker */
			}
		}
	}
	spriteCache.set(actor, frame);
	return frame;
}

/** Draw each actor's standing BAM frame at its live ARE position; marker as fallback. */
async function renderActors(eng, map, ctx) {
	let drawn = 0;
	for (const actor of map.actors) {
		if (!actor.Pos) continue;
		const frame = await actorFrame(eng, actor);
		if (frame) {
			drawActorFrame(ctx, frame, actor.Pos, false);
			drawn++;
		} else {
			ctx.fillStyle = "#ff5050";
			ctx.beginPath();
			ctx.arc(actor.Pos.x, actor.Pos.y, 6, 0, Math.PI * 2);
			ctx.fill();
		}
	}
	return drawn;
}

async function boot(filesystem, label) {
	setStatus(`booting ${label}…`);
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
	const areaName = (params.get("area") || "AR0601").toUpperCase();
	setStatus(`loading ${areaName}…`);

	// Area floor (ARE -> WED -> TIS) + searchmap through the core pipeline.
	const area = await composeAreaView({ scheduler: eng.scheduler, name: areaName });
	eng.cache.setSearchmap(areaName, area.searchmap);
	await eng.cache.prefetchArea(areaName);
	const map = eng.game.getMap(areaName);
	if (!map) throw new Error(`area ${areaName} not found`);
	map.initActors();

	canvas.width = area.canvas.width;
	canvas.height = area.canvas.height;
	const ctx = canvas.getContext("2d");
	const drawFloor = () => video.blit(area.canvas, 0, 0);
	drawFloor();
	const sprites = await renderActors(eng, map, ctx);

	// Demo party placeholder until GAM load: make the first actor controllable so the
	// movement loop (Map.updateScripts requires a party member) runs.
	const pc = map.actors[0];
	if (pc) {
		pc.InParty = true;
		pc.Selected = true;
	}

	emptyEl.style.display = "none";
	setStatus(
		`${areaName}: ${map.actors.length} actors (${sprites} sprites) · ${area.canvas.width}×${area.canvas.height}px · click to move`,
	);
	window.__grbBoot = eng; // debug handle

	// Click-to-move: click the floor to walk the demo party member there.
	canvas.addEventListener("click", (ev) => {
		if (!pc) return;
		const rect = canvas.getBoundingClientRect();
		const x = ((ev.clientX - rect.left) * canvas.width) / rect.width;
		const y = ((ev.clientY - rect.top) * canvas.height) / rect.height;
		pc.walkTo({ x: Math.round(x), y: Math.round(y) });
	});

	// Tick + render loop: advance the game, step actors, redraw sprites over the floor.
	let last = 0;
	let acc = 0;
	const TICK_MS = 1000 / 15; // GemRB default animation/tick rate
	function frame(t) {
		requestAnimationFrame(frame);
		if (!last) last = t;
		acc += t - last;
		last = t;
		let stepped = false;
		while (acc >= TICK_MS) {
			acc -= TICK_MS;
			// Game.updateScripts bumps Ticks (Scriptable.update), drains pathfinder results,
			// runs map scripts + actor movement (DoStep), then syncs the pathfinder.
			eng.game.updateScripts();
			eng.game.advanceTime(1);
			stepped = true;
		}
		if (stepped) {
			drawFloor();
			void renderActors(eng, map, ctx);
		}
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
