// GemRB.js browser host: pick a game root with the File System Access API,
// list areas from mastarea.2da, render each area floor (ARE → WED → TIS)
// through the same core pipeline the CLI uses, then pan/zoom it.
//
// Bundled by esbuild: `npm run dev` (watch + live reload) or `npm run build:web`.
// SPDX-License-Identifier: GPL-2.0-or-later

import { composeAreaView, extToType, parse2da } from "../../packages/core/src/index.js";
import { createGameSources } from "../../packages/core/src/resources/game-sources.js";
import { webCompression } from "../../packages/platform-web/src/compression.js";
import { WebFilesystem } from "../../packages/platform-web/src/filesystem.js";

const el = (id) => document.getElementById(id);
const statusEl = el("status");
const areasEl = el("areas");
const view = el("view");
const ctx = view.getContext("2d", { alpha: false });

/** @type {any} */
let game = null; // { scheduler, areas: string[] }
/** @type {ImageBitmap|null} */
let bitmap = null;
/** @type {Awaited<ReturnType<typeof composeAreaView>>["entities"]|null} */
let entities = null;
const camera = { scale: 1, tx: 0, ty: 0 };

function status(msg, isError = false) {
	statusEl.textContent = msg;
	statusEl.classList.toggle("error", isError);
}

// ---------------------------------------------------------------- loading

el("pick").addEventListener("click", async () => {
	if (!("showDirectoryPicker" in window)) {
		status("This browser has no File System Access API — use Chrome/Edge.", true);
		return;
	}
	let dir;
	try {
		dir = await window.showDirectoryPicker();
	} catch {
		return; // user cancelled
	}
	status(`Opening ${dir.name}…`);
	try {
		const filesystem = new WebFilesystem(dir);
		const { scheduler, key } = await createGameSources(
			filesystem,
			{},
			{ compression: webCompression },
		);
		if (!key) throw new Error("no chitin.key in this folder");
		game = { scheduler, areas: await listAreas(scheduler) };
		areasEl.disabled = false;
		el("fit").disabled = false;
		areasEl.replaceChildren(
			new Option(`— ${game.areas.length} areas from mastarea.2da —`, ""),
			...game.areas.map((a) => new Option(a, a)),
		);
		status(`chitin.key: ${key.bifs.length} BIF(s), ${key.resourceCount} resources`);
		el("empty")?.remove();
	} catch (err) {
		status(`Failed: ${err.message}`, true);
	}
});

async function listAreas(scheduler) {
	const text = await scheduler.getText("mastarea", extToType("2da"));
	if (!text) return [];
	const table = parse2da(text, "mastarea");
	return [...table.rowNames].sort();
}

areasEl.addEventListener("change", () => areasEl.value && loadArea(areasEl.value));

async function loadArea(name) {
	if (!game) return;
	status(`Rendering ${name}…`);
	const t0 = performance.now();
	try {
		const { canvas, entities: ents } = await composeAreaView({
			scheduler: game.scheduler,
			name,
		});
		entities = ents;
		el("entswrap").hidden = false;
		bitmap?.close?.();
		bitmap = await createImageBitmap(new ImageData(canvas.data, canvas.width, canvas.height));
		status(
			`${name}: ${canvas.width}×${canvas.height}px — ${Math.round(performance.now() - t0)} ms`,
		);
		fit();
	} catch (err) {
		status(`${name}: ${err.message}`, true);
	}
}

// ---------------------------------------------------------------- camera

function fit() {
	if (!bitmap) return;
	const { width: cw, height: ch } = view.getBoundingClientRect();
	camera.scale = Math.min(cw / bitmap.width, ch / bitmap.height);
	camera.tx = (cw - bitmap.width * camera.scale) / 2;
	camera.ty = (ch - bitmap.height * camera.scale) / 2;
	draw();
}

function draw() {
	const dpr = window.devicePixelRatio || 1;
	const rect = view.getBoundingClientRect();
	if (
		view.width !== Math.round(rect.width * dpr) ||
		view.height !== Math.round(rect.height * dpr)
	) {
		view.width = Math.round(rect.width * dpr);
		view.height = Math.round(rect.height * dpr);
	}
	ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
	ctx.fillStyle = "#0d0b09";
	ctx.fillRect(0, 0, rect.width, rect.height);
	if (bitmap) {
		ctx.setTransform(
			dpr * camera.scale,
			0,
			0,
			dpr * camera.scale,
			dpr * camera.tx,
			dpr * camera.ty,
		);
		ctx.imageSmoothingEnabled = false;
		ctx.drawImage(bitmap, 0, 0);
		if (entities && el("ents").checked) drawEntities(ctx);
	}
}

// ------------------------------------------------------------- entity overlay

// ARE coordinates share the tilemap pixel grid (64 px tiles), so markers go
// straight onto the world space. Sizes divide out camera.scale so strokes and
// labels keep a constant screen size. Ground items have no position of their
// own (they hang off container piles), so they are not drawn.
function drawEntities(ctx) {
	const k = 1 / camera.scale; // screen-constant factor
	ctx.save();
	ctx.lineWidth = 1.5 * k;
	ctx.font = `${11 * k}px system-ui, sans-serif`;
	ctx.textBaseline = "bottom";

	const stroke = (color) => {
		ctx.strokeStyle = color;
		ctx.fillStyle = color;
	};
	const label = (text, x, y) => {
		if (text) ctx.fillText(text, x + 3 * k, y - 3 * k);
	};
	const cross = (x, y, r) => {
		ctx.beginPath();
		ctx.moveTo(x - r, y);
		ctx.lineTo(x + r, y);
		ctx.moveTo(x, y - r);
		ctx.lineTo(x, y + r);
		ctx.stroke();
	};
	const poly = (points, x0, y0, w, h) => {
		ctx.beginPath();
		if (points) {
			ctx.moveTo(points[0].x, points[0].y);
			for (const p of points.slice(1)) ctx.lineTo(p.x, p.y);
			ctx.closePath();
		} else {
			ctx.rect(x0, y0, w, h);
		}
		ctx.stroke();
	};

	for (const ip of entities.infoPoints) {
		if (ip.bogus) continue; // GemRB skips these too
		stroke(ip.destination ? "#00c8ff" : "#ffb000");
		poly(ip.polygon, ip.bbox.x, ip.bbox.y, ip.bbox.w, ip.bbox.h);
		label(ip.name || ip.destination, ip.bbox.x, ip.bbox.y);
	}
	for (const c of entities.containers) {
		stroke("#40ff80");
		poly(c.polygon, c.bbox.x, c.bbox.y, c.bbox.w, c.bbox.h);
		label(`${c.name}${c.itemCount ? ` ×${c.itemCount}` : ""}`, c.pos.x, c.pos.y);
	}
	for (const s of entities.spawns) {
		stroke("#ff4040");
		ctx.beginPath();
		ctx.arc(s.pos.x, s.pos.y, Math.max(8, s.otherWalkDistance), 0, Math.PI * 2);
		ctx.stroke();
		label(`${s.name} (${s.enabled ? "on" : "off"})`, s.pos.x, s.pos.y);
	}
	for (const e of entities.entrances) {
		stroke("#ffffff");
		cross(e.pos.x, e.pos.y, 6 * k);
		label(e.name, e.pos.x, e.pos.y);
	}
	for (const a of entities.actors) {
		stroke("#ff40ff");
		cross(a.pos.x, a.pos.y, 6 * k);
		label(a.name || a.creResRef, a.pos.x, a.pos.y);
	}
	for (const an of entities.animations) {
		stroke("#8080ff");
		ctx.beginPath();
		ctx.moveTo(an.pos.x, an.pos.y - 5 * k);
		ctx.lineTo(an.pos.x + 5 * k, an.pos.y);
		ctx.lineTo(an.pos.x, an.pos.y + 5 * k);
		ctx.lineTo(an.pos.x - 5 * k, an.pos.y);
		ctx.closePath();
		ctx.stroke();
	}
	ctx.restore();
}

view.addEventListener("wheel", (e) => {
	if (!bitmap) return;
	e.preventDefault();
	const factor = Math.exp(-e.deltaY * 0.0015);
	const next = Math.min(64, Math.max(0.01, camera.scale * factor));
	const { offsetX: mx, offsetY: my } = e;
	camera.tx = mx - ((mx - camera.tx) * next) / camera.scale;
	camera.ty = my - ((my - camera.ty) * next) / camera.scale;
	camera.scale = next;
	draw();
});

{
	let drag = null;
	view.addEventListener("pointerdown", (e) => {
		drag = { x: e.offsetX, y: e.offsetY };
		view.classList.add("dragging");
		view.setPointerCapture(e.pointerId);
	});
	view.addEventListener("pointermove", (e) => {
		if (!drag) return;
		camera.tx += e.offsetX - drag.x;
		camera.ty += e.offsetY - drag.y;
		drag = { x: e.offsetX, y: e.offsetY };
		draw();
	});
	view.addEventListener("pointerup", () => {
		drag = null;
		view.classList.remove("dragging");
	});
}

el("fit").addEventListener("click", fit);
el("ents").addEventListener("change", draw);
view.addEventListener("dblclick", fit);
window.addEventListener("resize", draw);

// Live reload for the dev server only: scripts/dev-web.js defines __GRB_DEV__
// as true; production builds define it as false and esbuild folds this away.
// esbuild's serve exposes an SSE stream at /esbuild emitting "change" events.
if (typeof __GRB_DEV__ !== "undefined" && __GRB_DEV__) {
	new EventSource("/esbuild").addEventListener("change", () => location.reload());
}
