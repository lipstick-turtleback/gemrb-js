// GemRB.js boot host (docs/engine/boot-plan.md). Mounts a real game folder, boots the
// ported engine through the platform proxies, loads the starting area, and draws it.
// Movies skipped; audio is a no-op proxy for now. Actor BAM sprites are a later render
// step — for now actors are marked at their ARE positions over the area floor.
// SPDX-License-Identifier: GPL-2.0-or-later

import { composeAreaView } from "@grb/core";
import { bootEngine } from "@grb/engine";
import { webCompression } from "@grb/platform-web/compression";
import { WebFilesystem } from "@grb/platform-web/filesystem";
import { HttpFilesystem } from "@grb/platform-web/http-filesystem";
import { createInputService } from "@grb/platform-web/input";
import { createTimeService } from "@grb/platform-web/time";
import { createVideoService } from "@grb/platform-web/video";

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
	await eng.cache.prefetchArea(areaName);
	const map = eng.game.getMap(areaName);
	if (!map) throw new Error(`area ${areaName} not found`);

	// Area floor (ARE -> WED -> TIS) through the core pipeline, drawn via the video proxy.
	const area = await composeAreaView({ scheduler: eng.scheduler, name: areaName });
	canvas.width = area.canvas.width;
	canvas.height = area.canvas.height;
	video.blit(area.canvas, 0, 0);

	// Actor markers until BAM sprites are wired (render step).
	const ctx = canvas.getContext("2d");
	ctx.fillStyle = "#ff5050";
	for (const actor of map.actors) {
		if (!actor.Pos) continue;
		ctx.beginPath();
		ctx.arc(actor.Pos.x, actor.Pos.y, 6, 0, Math.PI * 2);
		ctx.fill();
	}

	emptyEl.style.display = "none";
	setStatus(
		`${areaName}: ${map.actors.length} actors · ${area.canvas.width}×${area.canvas.height}px · key ${eng.key?.resourceCount ?? 0} res`,
	);
	window.__grbBoot = eng; // debug handle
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
